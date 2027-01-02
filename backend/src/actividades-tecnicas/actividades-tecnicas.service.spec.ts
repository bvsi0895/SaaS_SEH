import { ConflictException, ForbiddenException } from "@nestjs/common";
import { mkdir, readFile, rm, writeFile } from "fs/promises";
const sharp = require("sharp") as any;
import {
  EstadoActividadTecnica,
  Prisma,
  Rol,
  TipoActividadTecnica,
} from "@prisma/client";
import { ActividadesTecnicasService } from "./actividades-tecnicas.service";

const context = {
  organizacionId: "org-a",
  empresaId: "empresa-a",
  organizacionEmpresaId: "relation-a",
  accesoEmpresaId: "access-a",
  usuarioId: "tech-a",
  rol: Rol.TECNICO,
};

const activity = {
  id: "activity-a",
  organizacionId: "org-a",
  empresaId: "empresa-a",
  organizacionEmpresaId: "relation-a",
  establecimientoId: "est-a",
  tecnicoId: "tech-a",
  tipo: TipoActividadTecnica.RELEVAMIENTO,
  inspeccionId: null,
  estado: EstadoActividadTecnica.PROGRAMADA,
  ubicaciones: [],
  evidencias: [],
};

const uploadContext = {
  organizacionId: "org-a",
  empresaId: "empresa-a",
  organizacionEmpresaId: "relation-a",
  accesoEmpresaId: "access-a",
  usuarioId: "tech-a",
  rol: Rol.TECNICO,
};

describe("ActividadesTecnicasService", () => {
  const makeService = () => {
    const prisma = {
      establecimiento: {
        findFirst: jest.fn().mockResolvedValue({ id: "est-a" }),
      },
      accesoEmpresa: {
        findFirst: jest.fn().mockResolvedValue({ id: "access-a" }),
      },
      inspeccion: { findFirst: jest.fn() },
      actividadTecnica: {
        findFirst: jest.fn(),
        create: jest.fn(),
        findMany: jest.fn(),
        updateMany: jest.fn(),
        findUniqueOrThrow: jest.fn(),
        update: jest.fn(),
      },
      actividadTecnicaUbicacion: { upsert: jest.fn() },
      actividadTecnicaEvidencia: { create: jest.fn() },
      $transaction: jest.fn(),
    };
    const tenancy = {
      getEstablishmentScope: jest.fn().mockResolvedValue(["est-a"]),
    };
    return {
      service: new ActividadesTecnicasService(
        prisma as never,
        tenancy as never,
      ),
      prisma,
      tenancy,
    };
  };

  it("usa exclusivamente el contexto autenticado y hace idempotente la clave por consultora", async () => {
    const { service, prisma } = makeService();
    prisma.actividadTecnica.findFirst.mockResolvedValueOnce(null);
    prisma.actividadTecnica.create.mockResolvedValue(activity);

    const created = await service.create(
      {
        tipo: TipoActividadTecnica.RELEVAMIENTO,
        establecimientoId: "est-a",
        idempotencyKey: "visit-1",
      },
      context,
    );
    expect(created).toEqual(activity);
    expect(prisma.actividadTecnica.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          organizacionId: "org-a",
          empresaId: "empresa-a",
          tecnicoId: "tech-a",
          creadoPorId: "tech-a",
        }),
      }),
    );

    prisma.actividadTecnica.findFirst.mockResolvedValueOnce(activity);
    await expect(
      service.create(
        {
          tipo: TipoActividadTecnica.RELEVAMIENTO,
          establecimientoId: "est-a",
          idempotencyKey: "visit-1",
        },
        context,
      ),
    ).resolves.toEqual(activity);
    expect(prisma.actividadTecnica.create).toHaveBeenCalledTimes(1);
  });

  it("permite autoasignar una visita al supervisor y mantiene la autorización contextual", async () => {
    const { service, prisma } = makeService();
    const supervisorContext = { ...context, usuarioId: "supervisor-a", rol: Rol.SUPERVISOR };
    prisma.actividadTecnica.create.mockResolvedValue({ ...activity, tecnicoId: "supervisor-a" });
    await service.create({ tipo: TipoActividadTecnica.RELEVAMIENTO, establecimientoId: "est-a" }, supervisorContext);
    expect(prisma.accesoEmpresa.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({
        empresaId: "empresa-a", organizacionEmpresaId: "relation-a", organizacionId: "org-a", activo: true,
        organizacionMiembro: expect.objectContaining({ usuarioId: "supervisor-a", activa: true }),
      }),
    }));
    expect(prisma.actividadTecnica.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ tecnicoId: "supervisor-a", creadoPorId: "supervisor-a" }),
    }));
    prisma.accesoEmpresa.findFirst.mockResolvedValue(null);
    await expect(service.create({
      tipo: TipoActividadTecnica.RELEVAMIENTO, establecimientoId: "est-a", tecnicoId: "supervisor-other",
    }, supervisorContext)).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.actividadTecnica.create).toHaveBeenCalledTimes(1);
  });

  it("rechaza un técnico que no tiene acceso operativo al establecimiento", async () => {
    const { service, prisma } = makeService();
    prisma.accesoEmpresa.findFirst.mockResolvedValue(null);
    await expect(
      service.create(
        { tipo: TipoActividadTecnica.RELEVAMIENTO, establecimientoId: "est-a" },
        context,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });

  it("registra inicio del servidor, ubicación GPS y evita dos actividades EN_CURSO del mismo técnico", async () => {
    const { service, prisma } = makeService();
    prisma.actividadTecnica.findFirst.mockResolvedValue(activity);
    const tx = {
      $executeRaw: jest.fn().mockResolvedValue(1),
      actividadTecnica: {
        findFirst: jest.fn().mockResolvedValue(null),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
        findUniqueOrThrow: jest.fn().mockResolvedValue({
          ...activity,
          estado: EstadoActividadTecnica.EN_CURSO,
        }),
      },
      actividadTecnicaUbicacion: { upsert: jest.fn() },
    };
    prisma.$transaction.mockImplementation(
      async (callback: (client: unknown) => Promise<unknown>) => callback(tx),
    );

    const started = await service.start(
      "activity-a",
      { latitud: -34.6, longitud: -58.4, precisionMetros: 5 },
      context,
    );
    expect(started.estado).toBe(EstadoActividadTecnica.EN_CURSO);
    expect(tx.$executeRaw).toHaveBeenCalledTimes(1);
    expect(tx.actividadTecnicaUbicacion.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({
          momento: "INICIO",
          origen: "GPS",
          estadoVerificacion: "PENDIENTE",
        }),
      }),
    );

    tx.actividadTecnica.findFirst.mockResolvedValue({ id: "other-activity" });
    await expect(
      service.start("activity-a", { excepcion: "solapamiento" }, context),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it("revalida contexto y autorización cuando recupera una clave después de P2002", async () => {
    const { service, prisma } = makeService();
    const uniqueError = new Prisma.PrismaClientKnownRequestError("unique", {
      code: "P2002",
      clientVersion: "test",
    });
    prisma.actividadTecnica.findFirst
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({
        ...activity,
        establecimientoId: "other-establishment",
      });
    prisma.actividadTecnica.create.mockRejectedValue(uniqueError);
    await expect(
      service.create(
        {
          tipo: TipoActividadTecnica.RELEVAMIENTO,
          establecimientoId: "est-a",
          idempotencyKey: "race-1",
        },
        context,
      ),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it("intersecta el filtro explícito de establecimiento con el ámbito técnico", async () => {
    const { service, prisma, tenancy } = makeService();
    tenancy.getEstablishmentScope.mockResolvedValue(["est-a", "est-b"]);
    prisma.actividadTecnica.findMany.mockResolvedValue([]);
    await service.list({ establecimientoId: "est-a" }, context);
    expect(prisma.actividadTecnica.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ establecimientoId: "est-a" }),
      }),
    );
    await expect(
      service.list({ establecimientoId: "est-c" }, context),
    ).resolves.toEqual([]);
    expect(prisma.actividadTecnica.findMany).toHaveBeenCalledTimes(1);
  });

  it("incluye una visita programada aunque todavía no tenga fecha de inicio", async () => {
    const { service, prisma } = makeService();
    const scheduled = {
      ...activity,
      fechaProgramada: new Date("2026-12-20T13:00:00.000Z"),
      inicio: null,
      fin: null,
    };
    prisma.actividadTecnica.findMany.mockResolvedValue([scheduled]);

    const result = await service.list(
      {
        fechaDesde: new Date("2026-12-20T03:00:00.000Z"),
        fechaHasta: new Date("2026-12-21T02:59:59.999Z"),
      },
      context,
    );

    expect(result).toEqual([scheduled]);
    expect(prisma.actividadTecnica.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          OR: [
            {
              fechaProgramada: {
                gte: new Date("2026-12-20T03:00:00.000Z"),
                lte: new Date("2026-12-21T02:59:59.999Z"),
              },
            },
            {
              inicio: {
                gte: new Date("2026-12-20T03:00:00.000Z"),
                lte: new Date("2026-12-21T02:59:59.999Z"),
              },
            },
            {
              fin: {
                gte: new Date("2026-12-20T03:00:00.000Z"),
                lte: new Date("2026-12-21T02:59:59.999Z"),
              },
            },
          ],
        }),
      }),
    );
  });

  it("no cancela si el estado persistido ya cambió a finalizado", async () => {
    const { service, prisma } = makeService();
    prisma.actividadTecnica.findFirst.mockResolvedValue({
      ...activity,
      estado: EstadoActividadTecnica.EN_CURSO,
    });
    prisma.actividadTecnica.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.cancel("activity-a", context)).rejects.toBeInstanceOf(
      ConflictException,
    );
    expect(prisma.actividadTecnica.updateMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          estado: {
            in: [
              EstadoActividadTecnica.PROGRAMADA,
              EstadoActividadTecnica.EN_CURSO,
            ],
          },
        }),
      }),
    );
  });

  describe("evidencia fotográfica autorizada", () => {
    const uploadDir = ".test-uploads-activities";
    const previousUploadDir = process.env.UPLOAD_DIR;

    beforeEach(async () => {
      process.env.UPLOAD_DIR = uploadDir;
      await rm(uploadDir, { recursive: true, force: true });
    });

    afterAll(async () => {
      await rm(uploadDir, { recursive: true, force: true });
      if (previousUploadDir === undefined) delete process.env.UPLOAD_DIR;
      else process.env.UPLOAD_DIR = previousUploadDir;
    });

    it("optimiza, persiste y devuelve una referencia interna de la fotografía", async () => {
      const { service, prisma } = makeService();
      prisma.actividadTecnica.findFirst.mockResolvedValue({ ...activity, estado: "PROGRAMADA" });
      prisma.actividadTecnicaEvidencia.create.mockImplementation(async ({ data }) => ({
        id: "evidence-a",
        ...data,
        creadoEn: new Date(),
      }));
      const input = await sharp({ create: { width: 240, height: 160, channels: 3, background: "red" } }).jpeg().toBuffer();

      const evidence = await service.addEvidencePhoto(
        "activity-a",
        { buffer: input, originalname: "evidence.jpg", mimetype: "image/jpeg" },
        "Registro de prueba",
        uploadContext,
      );

      expect(evidence).toEqual(expect.objectContaining({ tipo: "FOTO", descripcion: "Registro de prueba" }));
      expect(evidence.referencia).toMatch(/^\/api\/actividades-tecnicas\/activity-a\/evidencias\/activity-a-[0-9a-f-]+\.webp$/);
      const filename = evidence.referencia.split("/").pop() as string;
      const stored = await readFile(`${uploadDir}/actividades-tecnicas/${filename}`);
      expect((await sharp(stored).metadata()).format).toBe("webp");
      expect(prisma.actividadTecnicaEvidencia.create).toHaveBeenCalledWith(expect.objectContaining({
        data: expect.objectContaining({ tipo: "FOTO", referencia: evidence.referencia }),
      }));
    });

    it("no permite cargar ni visualizar una actividad de otro contexto", async () => {
      const { service, prisma } = makeService();
      prisma.actividadTecnica.findFirst.mockResolvedValue(null);
      const input = await sharp({ create: { width: 20, height: 20, channels: 3, background: "blue" } }).png().toBuffer();

      await expect(service.addEvidencePhoto(
        "activity-a",
        { buffer: input, originalname: "evidence.png", mimetype: "image/png" },
        undefined,
        { ...uploadContext, empresaId: "empresa-ajena", organizacionEmpresaId: "relation-ajena" },
      )).rejects.toThrow("Actividad técnica no encontrada");
      expect(prisma.actividadTecnicaEvidencia.create).not.toHaveBeenCalled();
    });

    it("recupera la fotografía sólo dentro del contexto autorizado", async () => {
      const { service, prisma } = makeService();
      const filename = "activity-a-authorized.webp";
      const stored = await sharp({ create: { width: 32, height: 24, channels: 3, background: "green" } }).webp().toBuffer();
      await mkdir(`${uploadDir}/actividades-tecnicas`, { recursive: true });
      await writeFile(`${uploadDir}/actividades-tecnicas/${filename}`, stored);
      prisma.actividadTecnica.findFirst.mockResolvedValue({
        ...activity,
        evidencias: [{ id: "evidence-a", tipo: "FOTO", referencia: `/api/actividades-tecnicas/activity-a/evidencias/${filename}` }],
      });

      await expect(service.getEvidencePhoto("activity-a", filename, uploadContext)).resolves.toEqual(stored);

      prisma.actividadTecnica.findFirst.mockResolvedValue(null);
      await expect(service.getEvidencePhoto("activity-a", filename, { ...uploadContext, empresaId: "empresa-ajena" }))
        .rejects.toThrow("Actividad técnica no encontrada");
    });

    it("no recupera una referencia que no pertenece a la actividad", async () => {
      const { service, prisma } = makeService();
      prisma.actividadTecnica.findFirst.mockResolvedValue({ ...activity, evidencias: [] });

      await expect(service.getEvidencePhoto("activity-a", "other.webp", uploadContext))
        .rejects.toThrow("Evidencia fotográfica no encontrada");
    });
  });
});


