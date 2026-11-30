import { ConflictException, ForbiddenException } from "@nestjs/common";
import {
  EstadoActividadTecnica,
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
  estado: EstadoActividadTecnica.PROGRAMADA,
  ubicaciones: [],
  evidencias: [],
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
        findUniqueOrThrow: jest
          .fn()
          .mockResolvedValue({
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
});

