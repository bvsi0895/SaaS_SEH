import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from "@nestjs/common";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import { basename, join } from "node:path";
import { randomUUID } from "node:crypto";
const sharp = require("sharp") as any;
import {
  EstadoActividadTecnica,
  EstadoRelacionEmpresa,
  FuenteActividadTecnica,
  MomentoUbicacionActividad,
  OrigenUbicacionActividad,
  Prisma,
  Rol,
  TipoActividadTecnica,
} from "@prisma/client";
import { PrismaService } from "../prisma/prisma.service";
import { TenancyService } from "../tenancy/tenancy.service";
import { isWithinPerimeter } from "../common/location/perimeter";
import {
  AddEvidenciaActividadDto,
  CreateActividadTecnicaDto,
  UbicacionActividadDto,
} from "./dto";

interface ActivityContext {
  organizacionId: string;
  empresaId: string;
  organizacionEmpresaId: string;
  accesoEmpresaId: string;
  usuarioId: string;
  rol: Rol;
}

interface ActivityFilters {
  estado?: EstadoActividadTecnica;
  tipo?: TipoActividadTecnica;
  tecnicoId?: string;
  establecimientoId?: string;
  fechaDesde?: Date;
  fechaHasta?: Date;
}

@Injectable()
export class ActividadesTecnicasService {
  private readonly activityInclude = {
    establecimiento: {
      select: { id: true, nombre: true, codigo: true, direccion: true, latitud: true, longitud: true, radioMetros: true },
    },
    tecnico: {
      select: { id: true, nombre: true, apellido: true, email: true },
    },
    creadoPor: {
      select: { id: true, nombre: true, apellido: true, email: true },
    },
    inspeccion: {
      select: {
        id: true,
        estado: true,
        fechaHoraInicio: true,
        fechaHoraFin: true,
      },
    },
    ubicaciones: { orderBy: { registradoEn: "asc" as const } },
    evidencias: { orderBy: { creadoEn: "asc" as const } },
  } as const;

  constructor(
    private readonly prisma: PrismaService,
    private readonly tenancy: TenancyService,
  ) {}

  private isAdministrativeRole(role: Rol) {
    return role === Rol.ADMIN_EMPRESA || role === Rol.SUPERVISOR;
  }

  private async assertEstablishmentAccess(
    context: ActivityContext,
    establecimientoId: string,
  ) {
    const establishment = await this.prisma.establecimiento.findFirst({
      where: {
        id: establecimientoId,
        empresaId: context.empresaId,
        activo: true,
      },
      select: { id: true },
    });
    if (!establishment)
      throw new NotFoundException("Establecimiento no encontrado");

    if (context.rol === Rol.TECNICO) {
      const scope = await this.tenancy.getEstablishmentScope(
        context.accesoEmpresaId,
        context.empresaId,
        context.organizacionEmpresaId,
      );
      if (scope !== undefined && !scope.includes(establecimientoId)) {
        throw new NotFoundException("Establecimiento no encontrado");
      }
    }
  }

  private async assertTechnicianAssignment(
    context: ActivityContext,
    tecnicoId: string,
    establecimientoId: string,
  ) {
    const access = await this.prisma.accesoEmpresa.findFirst({
      where: {
        organizacionEmpresaId: context.organizacionEmpresaId,
        organizacionId: context.organizacionId,
        empresaId: context.empresaId,
        activo: true,
        rol: { in: [Rol.TECNICO, Rol.SUPERVISOR, Rol.ADMIN_EMPRESA] },
        organizacionEmpresa: {
          estado: EstadoRelacionEmpresa.ACTIVA,
          empresa: { activa: true },
        },
        organizacionMiembro: {
          usuarioId: tecnicoId,
          activa: true,
          // La empresa legacy de Usuario no determina el contexto vigente.
          // La autorización efectiva proviene de este acceso organizacional.
          usuario: { activo: true },
        },
        OR: [
          { rol: { in: [Rol.ADMIN_EMPRESA, Rol.SUPERVISOR] } },
          {
            rol: Rol.TECNICO,
            establecimientos: {
              some: {
                establecimientoId,
                establecimiento: { empresaId: context.empresaId, activo: true },
              },
            },
          },
        ],
      },
      select: { id: true },
    });
    if (!access)
      throw new ForbiddenException(
        "El profesional no está autorizado para este establecimiento",
      );
  }

  private async resolveTechnician(
    context: ActivityContext,
    requestedTechnicianId?: string,
  ) {
    if (
      context.rol === Rol.TECNICO &&
      requestedTechnicianId &&
      requestedTechnicianId !== context.usuarioId
    ) {
      throw new ForbiddenException(
        "Un profesional sólo puede registrar actividades propias",
      );
    }
    if (!requestedTechnicianId) {
      if (!this.isAdministrativeRole(context.rol) && context.rol !== Rol.TECNICO) {
        throw new ForbiddenException("El rol actual no tiene permisos operativos");
      }
      return context.usuarioId;
    }
    return requestedTechnicianId;
  }

  private async findInspection(
    context: ActivityContext,
    inspeccionId: string,
    establecimientoId: string,
  ) {
    const inspection = await this.prisma.inspeccion.findFirst({
      where: {
        id: inspeccionId,
        empresaId: context.empresaId,
        organizacionEmpresaId: context.organizacionEmpresaId,
        organizacionEmpresa: {
          organizacionId: context.organizacionId,
          estado: EstadoRelacionEmpresa.ACTIVA,
        },
      },
      select: { id: true, establecimientoId: true },
    });
    if (!inspection)
      throw new NotFoundException(
        "Inspección no encontrada en el contexto activo",
      );
    if (
      inspection.establecimientoId &&
      inspection.establecimientoId !== establecimientoId
    ) {
      throw new ConflictException(
        "La inspección pertenece a otro establecimiento",
      );
    }
  }

  private async getActivity(id: string, context: ActivityContext) {
    const activity = await this.prisma.actividadTecnica.findFirst({
      where: {
        id,
        organizacionId: context.organizacionId,
        empresaId: context.empresaId,
        organizacionEmpresaId: context.organizacionEmpresaId,
      },
      include: this.activityInclude,
    });
    if (!activity)
      throw new NotFoundException("Actividad técnica no encontrada");
    if (
      context.rol === Rol.TECNICO &&
      activity.tecnicoId !== context.usuarioId
    ) {
      throw new NotFoundException("Actividad técnica no encontrada");
    }
    await this.assertEstablishmentAccess(context, activity.establecimientoId);
    return activity;
  }

  private async assertCanChange(
    activity: { tecnicoId: string; establecimientoId: string },
    context: ActivityContext,
  ) {
    if (
      context.rol === Rol.TECNICO &&
      activity.tecnicoId !== context.usuarioId
    ) {
      throw new NotFoundException("Actividad técnica no encontrada");
    }
    await this.assertEstablishmentAccess(context, activity.establecimientoId);
  }

  private async resolveIdempotentActivity(
    existing: {
      id: string;
      organizacionId: string;
      empresaId: string;
      organizacionEmpresaId: string;
      establecimientoId: string;
      tecnicoId: string;
      tipo: TipoActividadTecnica;
      inspeccionId: string | null;
    },
    dto: CreateActividadTecnicaDto,
    tecnicoId: string,
    context: ActivityContext,
  ) {
    if (
      existing.organizacionId !== context.organizacionId ||
      existing.empresaId !== context.empresaId ||
      existing.organizacionEmpresaId !== context.organizacionEmpresaId ||
      existing.establecimientoId !== dto.establecimientoId ||
      existing.tecnicoId !== tecnicoId ||
      existing.tipo !== dto.tipo ||
      (dto.inspeccionId !== undefined &&
        existing.inspeccionId !== dto.inspeccionId)
    ) {
      throw new ConflictException(
        "La clave idempotente ya fue utilizada para otra actividad",
      );
    }
    await this.assertEstablishmentAccess(context, existing.establecimientoId);
    await this.assertTechnicianAssignment(
      context,
      existing.tecnicoId,
      existing.establecimientoId,
    );
    return existing;
  }

  private locationData(
    location: UbicacionActividadDto | undefined,
    required: boolean,
  ) {
    const hasLatitude = location?.latitud !== undefined;
    const hasLongitude = location?.longitud !== undefined;
    if (hasLatitude !== hasLongitude) {
      throw new BadRequestException("Debe informar latitud y longitud juntas");
    }
    if (hasLatitude && hasLongitude) {
      if (location?.excepcion)
        throw new BadRequestException(
          "No combine coordenadas GPS con una excepción de ubicación",
        );
      return {
        latitud: location.latitud,
        longitud: location.longitud,
        precisionMetros: location.precisionMetros,
        origen: OrigenUbicacionActividad.GPS,
        estadoVerificacion: "PENDIENTE" as "PENDIENTE" | "VERIFICADA" | "FUERA_DE_PERIMETRO",
        excepcion: null,
      };
    }
    if (location?.excepcion) {
      return {
        latitud: null,
        longitud: null,
        precisionMetros: null,
        origen: OrigenUbicacionActividad.NO_DISPONIBLE,
        estadoVerificacion: "NO_DISPONIBLE" as const,
        excepcion: location.excepcion,
      };
    }
    if (required)
      throw new BadRequestException(
        "Debe informar GPS o documentar la excepción de ubicación",
      );
    return null;
  }

  private async saveLocation(
    tx: Prisma.TransactionClient,
    actividadId: string,
    momento: MomentoUbicacionActividad,
    location: UbicacionActividadDto | undefined,
    required: boolean,
  ) {
    const data = this.locationData(location, required);
    if (!data) return;
    if (data.origen === OrigenUbicacionActividad.GPS) {
      const activity = typeof (tx.actividadTecnica as any).findUnique === 'function'
        ? await tx.actividadTecnica.findUnique({
          where: { id: actividadId },
          select: { establecimiento: { select: { latitud: true, longitud: true, radioMetros: true } } },
        })
        : null;
      const inside = isWithinPerimeter(data.latitud!, data.longitud!, activity?.establecimiento?.latitud, activity?.establecimiento?.longitud, activity?.establecimiento?.radioMetros, data.precisionMetros || undefined);
      if (inside !== null) data.estadoVerificacion = inside ? "VERIFICADA" : "FUERA_DE_PERIMETRO";
    }
    await tx.actividadTecnicaUbicacion.upsert({
      where: { actividadId_momento: { actividadId, momento } },
      create: { actividadId, momento, ...data },
      update: { ...data, registradoEn: new Date() },
    });
  }

  async create(dto: CreateActividadTecnicaDto, context: ActivityContext) {
    await this.assertEstablishmentAccess(context, dto.establecimientoId);
    const tecnicoId = await this.resolveTechnician(context, dto.tecnicoId);
    await this.assertTechnicianAssignment(
      context,
      tecnicoId,
      dto.establecimientoId,
    );
    if (dto.inspeccionId)
      await this.findInspection(
        context,
        dto.inspeccionId,
        dto.establecimientoId,
      );

    if (dto.idempotencyKey) {
      const existing = await this.prisma.actividadTecnica.findFirst({
        where: {
          organizacionId: context.organizacionId,
          idempotencyKey: dto.idempotencyKey,
        },
        include: this.activityInclude,
      });
      if (existing) {
        return this.resolveIdempotentActivity(
          existing,
          dto,
          tecnicoId,
          context,
        );
      }
    }

    const data = {
      tipo: dto.tipo,
      fechaProgramada: dto.fechaProgramada
        ? new Date(dto.fechaProgramada)
        : undefined,
      responsableSectorNombre: dto.responsableSectorNombre,
      responsableSectorCargo: dto.responsableSectorCargo,
      descripcion: dto.descripcion,
      observaciones: dto.observaciones,
      idempotencyKey: dto.idempotencyKey,
      fuenteRegistro: dto.fuenteRegistro || FuenteActividadTecnica.WEB,
      organizacionId: context.organizacionId,
      empresaId: context.empresaId,
      organizacionEmpresaId: context.organizacionEmpresaId,
      establecimientoId: dto.establecimientoId,
      tecnicoId,
      creadoPorId: context.usuarioId,
      inspeccionId: dto.inspeccionId,
    };

    try {
      return await this.prisma.actividadTecnica.create({
        data,
        include: this.activityInclude,
      });
    } catch (error) {
      if (
        dto.idempotencyKey &&
        error instanceof Prisma.PrismaClientKnownRequestError &&
        error.code === "P2002"
      ) {
        const existing = await this.prisma.actividadTecnica.findFirst({
          where: {
            organizacionId: context.organizacionId,
            idempotencyKey: dto.idempotencyKey,
          },
          include: this.activityInclude,
        });
        if (existing) {
          return this.resolveIdempotentActivity(
            existing,
            dto,
            tecnicoId,
            context,
          );
        }
      }
      throw error;
    }
  }

  async list(filters: ActivityFilters, context: ActivityContext) {
    const establishmentScope =
      context.rol === Rol.TECNICO
        ? await this.tenancy.getEstablishmentScope(
            context.accesoEmpresaId,
            context.empresaId,
            context.organizacionEmpresaId,
          )
        : undefined;
    if (establishmentScope && establishmentScope.length === 0) return [];
    if (
      filters.establecimientoId &&
      establishmentScope &&
      !establishmentScope.includes(filters.establecimientoId)
    )
      return [];
    const tecnicoId =
      context.rol === Rol.TECNICO ? context.usuarioId : filters.tecnicoId;
    const establishmentFilter = filters.establecimientoId
      ? { establecimientoId: filters.establecimientoId }
      : establishmentScope
        ? { establecimientoId: { in: establishmentScope } }
        : {};
    const dateRange = filters.fechaDesde || filters.fechaHasta
      ? {
          ...(filters.fechaDesde ? { gte: filters.fechaDesde } : {}),
          ...(filters.fechaHasta ? { lte: filters.fechaHasta } : {}),
        }
      : undefined;
    return this.prisma.actividadTecnica.findMany({
      where: {
        organizacionId: context.organizacionId,
        empresaId: context.empresaId,
        organizacionEmpresaId: context.organizacionEmpresaId,
        ...(tecnicoId ? { tecnicoId } : {}),
        ...(filters.estado ? { estado: filters.estado } : {}),
        ...(filters.tipo ? { tipo: filters.tipo } : {}),
        ...establishmentFilter,
        ...(dateRange
          ? {
              OR: [
                { fechaProgramada: dateRange },
                { inicio: dateRange },
                { fin: dateRange },
              ],
            }
          : {}),
      },
      include: this.activityInclude,
      orderBy: [
        { fechaProgramada: "asc" },
        { inicio: "desc" },
        { createdAt: "desc" },
      ],
    });
  }

  async findOne(id: string, context: ActivityContext) {
    return this.getActivity(id, context);
  }

  async start(
    id: string,
    location: UbicacionActividadDto | undefined,
    context: ActivityContext,
  ) {
    const activity = await this.getActivity(id, context);
    await this.assertCanChange(activity, context);
    if (activity.estado !== EstadoActividadTecnica.PROGRAMADA) {
      throw new ConflictException(
        "Sólo se pueden iniciar actividades programadas",
      );
    }
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      // Serializa los inicios del mismo técnico. Las actividades programadas
      // pueden superponerse, pero un técnico no puede tener dos visitas
      // presenciales EN_CURSO al mismo tiempo.
      await tx.$executeRaw(
        Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${activity.tecnicoId}, 0))`,
      );
      const concurrent = await tx.actividadTecnica.findFirst({
        where: {
          id: { not: id },
          organizacionId: context.organizacionId,
          tecnicoId: activity.tecnicoId,
          estado: EstadoActividadTecnica.EN_CURSO,
        },
        select: { id: true },
      });
      if (concurrent)
        throw new ConflictException(
          "El técnico ya tiene otra actividad en curso",
        );
      const updated = await tx.actividadTecnica.updateMany({
        where: {
          id,
          organizacionId: context.organizacionId,
          organizacionEmpresaId: context.organizacionEmpresaId,
          estado: EstadoActividadTecnica.PROGRAMADA,
        },
        data: {
          estado: EstadoActividadTecnica.EN_CURSO,
          inicio: now,
          fin: null,
        },
      });
      if (updated.count !== 1)
        throw new ConflictException(
          "La actividad ya fue iniciada o modificada",
        );
      await this.saveLocation(
        tx,
        id,
        MomentoUbicacionActividad.INICIO,
        location,
        true,
      );
      return tx.actividadTecnica.findUniqueOrThrow({
        where: { id },
        include: this.activityInclude,
      });
    });
  }

  async finish(
    id: string,
    location: UbicacionActividadDto | undefined,
    context: ActivityContext,
  ) {
    const activity = await this.getActivity(id, context);
    await this.assertCanChange(activity, context);
    if (activity.estado !== EstadoActividadTecnica.EN_CURSO) {
      throw new ConflictException(
        "Sólo se pueden finalizar actividades en curso",
      );
    }
    const now = new Date();
    return this.prisma.$transaction(async (tx) => {
      const updated = await tx.actividadTecnica.updateMany({
        where: {
          id,
          organizacionId: context.organizacionId,
          organizacionEmpresaId: context.organizacionEmpresaId,
          estado: EstadoActividadTecnica.EN_CURSO,
        },
        data: { estado: EstadoActividadTecnica.FINALIZADA, fin: now },
      });
      if (updated.count !== 1)
        throw new ConflictException(
          "La actividad ya fue finalizada o modificada",
        );
      if (location && Object.keys(location).length > 0)
        await this.saveLocation(
          tx,
          id,
          MomentoUbicacionActividad.FIN,
          location,
          true,
        );
      return tx.actividadTecnica.findUniqueOrThrow({
        where: { id },
        include: this.activityInclude,
      });
    });
  }

  async cancel(id: string, context: ActivityContext) {
    const activity = await this.getActivity(id, context);
    await this.assertCanChange(activity, context);
    if (
      activity.estado === EstadoActividadTecnica.FINALIZADA ||
      activity.estado === EstadoActividadTecnica.CANCELADA
    ) {
      throw new ConflictException(
        "La actividad no puede cancelarse en su estado actual",
      );
    }
    const updated = await this.prisma.actividadTecnica.updateMany({
      where: {
        id,
        organizacionId: context.organizacionId,
        empresaId: context.empresaId,
        organizacionEmpresaId: context.organizacionEmpresaId,
        estado: {
          in: [
            EstadoActividadTecnica.PROGRAMADA,
            EstadoActividadTecnica.EN_CURSO,
          ],
        },
      },
      data: { estado: EstadoActividadTecnica.CANCELADA },
    });
    if (updated.count !== 1) {
      throw new ConflictException(
        "La actividad ya fue finalizada, cancelada o modificada",
      );
    }
    return this.prisma.actividadTecnica.findUniqueOrThrow({
      where: { id },
      include: this.activityInclude,
    });
  }

  async addEvidence(
    id: string,
    dto: AddEvidenciaActividadDto,
    context: ActivityContext,
  ) {
    const activity = await this.getActivity(id, context);
    await this.assertCanChange(activity, context);
    if (activity.estado === EstadoActividadTecnica.CANCELADA)
      throw new ConflictException(
        "No se pueden agregar evidencias a una actividad cancelada",
      );
    if (
      /^(https?:|data:|javascript:)/i.test(dto.referencia) ||
      dto.referencia.includes("..") ||
      !/^(\/api\/|uploads\/)/i.test(dto.referencia)
    ) {
      throw new BadRequestException(
        "La evidencia debe ser una referencia interna de una carga autorizada",
      );
    }
    return this.prisma.actividadTecnicaEvidencia.create({
      data: {
        actividadId: id,
        tipo: dto.tipo,
        referencia: dto.referencia,
        descripcion: dto.descripcion,
      },
    });
  }

  async addEvidencePhoto(
    id: string,
    file: { buffer: Buffer; originalname: string; mimetype: string },
    descripcion: string | undefined,
    context: ActivityContext,
  ) {
    const activity = await this.getActivity(id, context);
    await this.assertCanChange(activity, context);
    if (activity.estado === EstadoActividadTecnica.CANCELADA) throw new ConflictException("No se pueden agregar evidencias a una actividad cancelada");
    let optimized: Buffer;
    try {
      optimized = await sharp(file.buffer, { limitInputPixels: 40_000_000, failOn: "warning" })
        .rotate()
        .resize({ width: 1920, height: 1920, fit: "inside", withoutEnlargement: true })
        .webp({ quality: 82 })
        .toBuffer();
    } catch {
      throw new BadRequestException("La imagen está corrupta o supera los límites permitidos");
    }
    const filename = `${id}-${randomUUID()}.webp`;
    const uploadDir = join(process.cwd(), process.env.UPLOAD_DIR || "./uploads", "actividades-tecnicas");
    await mkdir(uploadDir, { recursive: true });
    const filePath = join(uploadDir, filename);
    await writeFile(filePath, optimized, { flag: "wx" });
    try {
      return await this.addEvidence(id, {
        tipo: "FOTO",
        referencia: `/api/actividades-tecnicas/${id}/evidencias/${filename}`,
        descripcion,
      }, context);
    } catch (error) {
      await unlink(filePath).catch(() => undefined);
      throw error;
    }
  }

  async getEvidencePhoto(
    id: string,
    filename: string,
    context: ActivityContext,
  ) {
    const activity = await this.getActivity(id, context);
    const safeFilename = basename(filename);
    const evidence = activity.evidencias.find(
      (item) => item.tipo === "FOTO" && basename(item.referencia) === safeFilename,
    );
    if (!evidence) throw new NotFoundException("Evidencia fotográfica no encontrada");

    const uploadDir = join(process.cwd(), process.env.UPLOAD_DIR || "./uploads", "actividades-tecnicas");
    return readFile(join(uploadDir, safeFilename));
  }
}


