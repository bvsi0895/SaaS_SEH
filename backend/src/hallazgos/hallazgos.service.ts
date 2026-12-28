import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
  Optional,
} from '@nestjs/common';
import { mkdir, readFile, unlink, writeFile } from 'fs/promises';
import { join, basename } from 'path';
import { randomUUID } from 'crypto';
// Sharp is CommonJS at runtime in the current Nest/Jest toolchain.
const sharp = require('sharp') as any;
import { PrismaService } from '../prisma/prisma.service';
import { CreateHallazgoDto, UpdateHallazgoDto, ResolverHallazgoDto } from './dto';
import { EstadoHallazgo, EstadoInspeccion, EstadoRelacionEmpresa, NivelRiesgo, Prisma, Rol, TipoEventoHallazgo } from '@prisma/client';
import { TenancyService } from '../tenancy/tenancy.service';

@Injectable()
export class HallazgosService {
  private static activeImageOptimizations = 0;

  constructor(private prisma: PrismaService, @Optional() private tenancy?: TenancyService) {
    const configuredConcurrency = Number(process.env.SHARP_CONCURRENCY || 1);
    const concurrency = Number.isFinite(configuredConcurrency) && configuredConcurrency >= 1
      ? Math.floor(configuredConcurrency)
      : 1;
    sharp.concurrency(concurrency);
    sharp.cache({ memory: 32, files: 0, items: 100 });
  }

  private isSupportedImage(buffer: Buffer): boolean {
    return (
      (buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff) ||
      (buffer.length >= 8 && buffer.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) ||
      (buffer.length >= 12 && buffer.subarray(0, 4).toString() === 'RIFF' && buffer.subarray(8, 12).toString() === 'WEBP')
    );
  }

  private getUploadDir() {
    return join(process.cwd(), process.env.UPLOAD_DIR || './uploads', 'hallazgos');
  }

  private getMaxImagePixels(): number {
    const configured = Number(process.env.MAX_IMAGE_PIXELS || 40_000_000);
    return Number.isFinite(configured) && configured > 0 ? configured : 40_000_000;
  }

  private getWebpQuality(): number {
    const configured = Number(process.env.WEBP_QUALITY || 82);
    return Number.isFinite(configured) && configured >= 1 && configured <= 100 ? configured : 82;
  }

  private resolveFindingLocation(dto: CreateHallazgoDto) {
    const textMatch = dto.ubicacionTexto.match(/\(GPS:\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)\s*$/i);
    const latitud = dto.latitud ?? (textMatch ? Number(textMatch[1]) : undefined);
    const longitud = dto.longitud ?? (textMatch ? Number(textMatch[2]) : undefined);
    if ((latitud === undefined) !== (longitud === undefined)) {
      throw new BadRequestException('Debe informar latitud y longitud juntas');
    }
    return { latitud, longitud };
  }

  private getMaxConcurrentOptimizations(): number {
    const configured = Number(process.env.MAX_IMAGE_PROCESSING_CONCURRENCY || 1);
    return Number.isFinite(configured) && configured >= 1 ? Math.floor(configured) : 1;
  }

  private async optimizeImage(buffer: Buffer): Promise<Buffer> {
    const maxConcurrent = this.getMaxConcurrentOptimizations();
    while (HallazgosService.activeImageOptimizations >= maxConcurrent) {
      await new Promise((resolve) => setTimeout(resolve, 10));
    }
    HallazgosService.activeImageOptimizations += 1;
    const maxImagePixels = this.getMaxImagePixels();
    try {
      const image = sharp(buffer, {
        limitInputPixels: maxImagePixels,
        failOn: 'warning',
      });
      const metadata = await image.metadata();
      if (!metadata.width || !metadata.height || metadata.width * metadata.height > maxImagePixels) {
        throw new Error('image dimensions exceed the configured limit');
      }

      return image
        .rotate()
        .resize({
          width: 1920,
          height: 1920,
          fit: 'inside',
          withoutEnlargement: true,
        })
        .webp({ quality: this.getWebpQuality() })
        .toBuffer();
    } catch {
      throw new BadRequestException('La imagen está corrupta o supera los límites permitidos');
    } finally {
      HallazgosService.activeImageOptimizations -= 1;
    }
  }

  async addPhoto(id: string, empresaId: string, file: { buffer: Buffer; originalname: string }, organizacionEmpresaId?: string, usuarioId?: string, accesoEmpresaId?: string) {
    const hallazgo = await this.findOne(id, empresaId, organizacionEmpresaId, usuarioId, accesoEmpresaId);
    // Los técnicos solo pueden incorporar evidencias a hallazgos de sus propias
    // inspecciones y mientras la inspección siga abierta. Los administradores
    // conservan el comportamiento administrativo existente.
    if (usuarioId && (hallazgo.inspeccion.asignadoA?.id ?? hallazgo.inspeccion.usuario?.id) !== usuarioId) {
      throw new NotFoundException('Hallazgo no encontrado');
    }
    // A follow-up resolution may happen after the inspection is finalized. The
    // finding remains immutable as an inspection response, while its evidence
    // is appended to the finding lifecycle.
    if (!this.isSupportedImage(file.buffer)) {
      throw new BadRequestException('El contenido no corresponde a una imagen JPG, PNG o WEBP válida');
    }
    const optimized = await this.optimizeImage(file.buffer);
    const filename = `${id}-${randomUUID()}.webp`;
    const uploadDir = this.getUploadDir();
    await mkdir(uploadDir, { recursive: true });
    const filePath = join(uploadDir, filename);
    await writeFile(filePath, optimized, { flag: 'wx' });
    const photos = hallazgo.fotosUrls ? JSON.parse(hallazgo.fotosUrls) as string[] : [];
    photos.push(`/api/hallazgos/${id}/fotos/${filename}`);
    try {
      return await this.prisma.hallazgo.update({
        where: { id },
        data: { fotosUrls: JSON.stringify(photos) },
      });
    } catch (error) {
      await unlink(filePath).catch(() => undefined);
      throw error;
    }
  }

  async getPhoto(id: string, filename: string, empresaId: string, organizacionEmpresaId?: string, usuarioId?: string, accesoEmpresaId?: string) {
    const hallazgo = await this.findOne(id, empresaId, organizacionEmpresaId, usuarioId, accesoEmpresaId);
    const photos = hallazgo.fotosUrls ? JSON.parse(hallazgo.fotosUrls) as string[] : [];
    if (!photos.some((photo) => basename(photo) === filename)) {
      throw new NotFoundException('Foto no encontrada');
    }
    return readFile(join(this.getUploadDir(), basename(filename)));
  }

  /** Lee una evidencia para procesos internos ya autorizados, sin exponer una URL pública. */
  async readPhotoForReport(id: string, filename: string, empresaId: string, organizacionEmpresaId: string) {
    return this.getPhoto(id, filename, empresaId, organizacionEmpresaId);
  }

  /**
   * Obtener todos los hallazgos de una empresa
   */
  async findAll(
    empresaId: string,
    filters?: {
      nivelRiesgo?: NivelRiesgo;
      estado?: EstadoHallazgo;
      inspeccionId?: string;
      conAccionesCorrectivas?: boolean;
      fechaDesde?: Date;
      fechaHasta?: Date;
      establecimientoId?: string;
    },
    organizacionEmpresaId?: string,
    usuarioId?: string,
    accesoEmpresaId?: string,
  ) {
    const allowed = this.tenancy && accesoEmpresaId ? await this.tenancy.getEstablishmentScope(accesoEmpresaId, empresaId, organizacionEmpresaId) : undefined;
    if (filters?.establecimientoId && allowed !== undefined && !allowed.includes(filters.establecimientoId)) throw new NotFoundException('Establecimiento no encontrado');
    const establishmentFilter = filters?.establecimientoId ? { establecimientoId: filters.establecimientoId } : allowed !== undefined ? { establecimientoId: { in: allowed } } : {};
    return this.prisma.hallazgo.findMany({
      where: {
        inspeccion: { empresaId, ...(organizacionEmpresaId && { organizacionEmpresaId }), ...establishmentFilter },
        ...(filters?.nivelRiesgo && { nivelRiesgo: filters.nivelRiesgo }),
        ...(filters?.estado && { estado: filters.estado }),
        ...(filters?.inspeccionId && { inspeccionId: filters.inspeccionId }),
        ...(filters?.conAccionesCorrectivas !== undefined && {
          accionesCorrectivas: filters.conAccionesCorrectivas
            ? { some: {} }
            : { none: {} },
        }),
        ...(filters?.fechaDesde && { createdAt: { gte: filters.fechaDesde } }),
        ...(filters?.fechaHasta && { createdAt: { lte: filters.fechaHasta } }),
        ...(usuarioId && {
          OR: [
            { inspeccion: { asignadoAId: usuarioId } },
            { accionesCorrectivas: { some: { responsableId: usuarioId } } },
          ],
        }),
      },
      include: {
        inspeccion: {
          select: {
            id: true,
            sector: true,
            fechaHoraInicio: true,
            checklist: { select: { nombre: true } },
            asignadoA: { select: { id: true, nombre: true, apellido: true } },
            usuario: { select: { id: true, nombre: true, apellido: true } },
          },
        },
        accionesCorrectivas: {
          select: {
            id: true,
            descripcion: true,
            estado: true,
            fechaCompromiso: true,
            responsable: { select: { id: true, nombre: true, apellido: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
    });
  }

  /**
   * Obtener hallazgo por ID
   */
  async findOne(id: string, empresaId?: string, organizacionEmpresaId?: string, usuarioId?: string, accesoEmpresaId?: string) {
    const hallazgo = await this.prisma.hallazgo.findUnique({
      where: { id },
      include: {
        inspeccion: {
          select: {
            id: true,
            sector: true,
            fechaHoraInicio: true,
            estado: true,
            empresaId: true,
            organizacionEmpresaId: true,
            establecimientoId: true,
            latitud: true,
            longitud: true,
            checklist: { select: { id: true, nombre: true } },
            asignadoA: { select: { id: true, nombre: true, apellido: true } },
            usuario: { select: { id: true, nombre: true, apellido: true } },
          },
        },
        accionesCorrectivas: {
          include: {
            responsable: { select: { id: true, nombre: true, apellido: true } },
            creador: { select: { id: true, nombre: true, apellido: true } },
          },
        },
        historial: {
          orderBy: { createdAt: 'desc' },
          include: {
            usuario: { select: { id: true, nombre: true, apellido: true } },
            responsable: { select: { id: true, nombre: true, apellido: true } },
          },
        },
      },
    });

    if (!hallazgo) {
      throw new NotFoundException('Hallazgo no encontrado');
    }

    if (empresaId && hallazgo.inspeccion.empresaId !== empresaId) {
      throw new NotFoundException('Hallazgo no encontrado');
    }
    if (organizacionEmpresaId && hallazgo.inspeccion.organizacionEmpresaId !== organizacionEmpresaId) {
      throw new NotFoundException('Hallazgo no encontrado');
    }
    if (
      usuarioId &&
      (hallazgo.inspeccion.asignadoA?.id ?? hallazgo.inspeccion.usuario?.id) !== usuarioId &&
      !hallazgo.accionesCorrectivas.some((accion) => accion.responsable?.id === usuarioId)
    ) {
      throw new NotFoundException('Hallazgo no encontrado');
    }
    if (usuarioId && this.tenancy && accesoEmpresaId) {
      const allowed = await this.tenancy.getEstablishmentScope(accesoEmpresaId, empresaId || hallazgo.inspeccion.empresaId, organizacionEmpresaId);
      if (!hallazgo.inspeccion.establecimientoId || (allowed !== undefined && !allowed.includes(hallazgo.inspeccion.establecimientoId))) throw new NotFoundException('Hallazgo no encontrado');
    }

    return hallazgo;
  }

  /**
   * Crear nuevo hallazgo
   */
  async create(createHallazgoDto: CreateHallazgoDto, empresaId?: string, organizacionEmpresaId?: string, usuarioId?: string, accesoEmpresaId?: string) {
    const findingLocation = this.resolveFindingLocation(createHallazgoDto);
    // Verificar que la inspección existe
    const inspeccion = await this.prisma.inspeccion.findUnique({
      where: { id: createHallazgoDto.inspeccionId },
    });

    if (!inspeccion) {
      throw new NotFoundException('Inspección no encontrada');
    }

    if (empresaId && inspeccion.empresaId !== empresaId) {
      throw new NotFoundException('Inspección no encontrada');
    }
    if (organizacionEmpresaId && inspeccion.organizacionEmpresaId !== organizacionEmpresaId) {
      throw new NotFoundException('Inspección no encontrada');
    }
    if (usuarioId && inspeccion.asignadoAId !== usuarioId) {
      throw new NotFoundException('Inspección no encontrada');
    }
    if (usuarioId && this.tenancy && accesoEmpresaId) {
      const allowed = await this.tenancy.getEstablishmentScope(accesoEmpresaId, empresaId || inspeccion.empresaId, organizacionEmpresaId);
      if (!inspeccion.establecimientoId || (allowed !== undefined && !allowed.includes(inspeccion.establecimientoId))) throw new NotFoundException('Inspección no encontrada');
    }

    // Solo crear hallazgos en inspecciones en progreso
    if (inspeccion.estado !== EstadoInspeccion.EN_PROGRESO) {
      throw new BadRequestException(
        'Solo se pueden agregar hallazgos a inspecciones en progreso',
      );
    }

    if (createHallazgoDto.inspeccionItemId) {
      const item = await this.prisma.inspeccionItem.findUnique({
        where: { id: createHallazgoDto.inspeccionItemId },
        select: { id: true, inspeccionId: true },
      });
      if (!item || item.inspeccionId !== createHallazgoDto.inspeccionId) {
        throw new BadRequestException('El ítem no pertenece a la inspección');
      }

      const existing = await this.prisma.hallazgo.findUnique({
        where: { inspeccionItemId: createHallazgoDto.inspeccionItemId },
      });
      if (existing) {
        return this.update(existing.id, {
          titulo: createHallazgoDto.titulo,
          descripcion: createHallazgoDto.descripcion,
          nivelRiesgo: createHallazgoDto.nivelRiesgo,
          ubicacionTexto: createHallazgoDto.ubicacionTexto,
          ...findingLocation,
        }, empresaId, organizacionEmpresaId, usuarioId, accesoEmpresaId);
      }
    }

    const hallazgo = await this.prisma.$transaction(async (tx) => {
      const created = await tx.hallazgo.create({
        data: {
          inspeccionId: createHallazgoDto.inspeccionId,
          ...(createHallazgoDto.inspeccionItemId && { inspeccionItemId: createHallazgoDto.inspeccionItemId }),
          titulo: createHallazgoDto.titulo,
          descripcion: createHallazgoDto.descripcion,
          nivelRiesgo: createHallazgoDto.nivelRiesgo,
          ubicacionTexto: createHallazgoDto.ubicacionTexto,
          ...findingLocation,
        },
        include: {
          inspeccion: {
            select: { id: true, sector: true },
          },
        },
      });
      if (usuarioId) {
        await tx.hallazgoHistorial.create({
          data: {
            hallazgoId: created.id,
            tipo: TipoEventoHallazgo.CREACION,
            estadoNuevo: EstadoHallazgo.PENDIENTE,
            descripcion: 'Hallazgo registrado durante la inspección',
            usuarioId,
          },
        });
      }
      return created;
    });
    return hallazgo;
  }

  private async validateResolutionResponsible(
    responsableId: string | undefined,
    responsableTexto: string | undefined,
    responsableCargo: string | undefined,
    empresaId: string,
    organizacionEmpresaId: string,
    establecimientoId?: string | null,
  ) {
    const normalizedText = responsableTexto?.trim() || undefined;
    const normalizedCargo = responsableCargo?.trim() || undefined;
    if (responsableId && normalizedText) {
      throw new BadRequestException('Seleccione un responsable interno o una persona no registrada, no ambos');
    }
    if (!normalizedText && normalizedCargo) {
      throw new BadRequestException('El cargo requiere el nombre de una persona no registrada');
    }
    if (!responsableId && !normalizedText) {
      return { responsableTexto: undefined, responsableCargo: undefined };
    }
    if (normalizedText) {
      return { responsableTexto: normalizedText, responsableCargo: normalizedCargo };
    }
    const responsible = await this.prisma.usuario.findFirst({
      where: {
        id: responsableId,
        empresaId,
        activo: true,
        membresiasOrganizacion: {
          some: {
            activa: true,
            accesosEmpresa: {
              some: {
                empresaId,
                organizacionEmpresaId,
                activo: true,
                organizacionEmpresa: { estado: EstadoRelacionEmpresa.ACTIVA },
                rol: { in: [Rol.ADMIN_EMPRESA, Rol.SUPERVISOR, Rol.TECNICO] },
                ...(establecimientoId && {
                  OR: [
                    { rol: { in: [Rol.ADMIN_EMPRESA, Rol.SUPERVISOR] } },
                    {
                      rol: Rol.TECNICO,
                      establecimientos: {
                        some: {
                          establecimientoId,
                          establecimiento: { empresaId, activo: true },
                        },
                      },
                    },
                  ],
                }),
              },
            },
          },
        },
      },
      select: { id: true },
    });
    if (!responsible) throw new BadRequestException('El responsable de la resolución no está autorizado');
    return { responsableTexto: undefined, responsableCargo: undefined };
  }

  private parseEvidenceUrls(fotosUrls: string | null | undefined): string[] {
    if (!fotosUrls) return [];
    try {
      const parsed = JSON.parse(fotosUrls);
      return Array.isArray(parsed) && parsed.every((item) => typeof item === 'string') ? parsed : [];
    } catch {
      return [];
    }
  }

  private assertAuthorizedEvidenceUrls(hallazgo: { fotosUrls?: string | null }, evidenceUrls?: string[]) {
    if (!evidenceUrls?.length) return;
    const authorized = new Set(this.parseEvidenceUrls(hallazgo.fotosUrls));
    if (evidenceUrls.some((url) => !authorized.has(url))) {
      throw new BadRequestException('Cada evidencia debe pertenecer al mismo hallazgo y contexto autorizado');
    }
  }

  async validateEvidenceUrlsForFinding(
    id: string,
    evidenceUrls: string[] | undefined,
    empresaId: string,
    organizacionEmpresaId?: string,
  ) {
    const hallazgo = await this.findOne(id, empresaId, organizacionEmpresaId);
    this.assertAuthorizedEvidenceUrls(hallazgo, evidenceUrls);
  }

  private assertCanResolve(hallazgo: any, usuarioId?: string, rol?: Rol) {
    if (rol === Rol.TECNICO && hallazgo.inspeccion.asignadoA?.id !== usuarioId) {
      throw new NotFoundException('Hallazgo no encontrado');
    }
  }

  async resolver(
    id: string,
    dto: ResolverHallazgoDto,
    empresaId: string,
    organizacionEmpresaId: string,
    usuarioId: string,
    rol: Rol,
    accesoEmpresaId?: string,
  ) {
    const hallazgo = await this.findOne(id, empresaId, organizacionEmpresaId, rol === Rol.TECNICO ? usuarioId : undefined, accesoEmpresaId);
    this.assertCanResolve(hallazgo, usuarioId, rol);
    if (hallazgo.estado === EstadoHallazgo.SOLUCIONADO) throw new BadRequestException('El hallazgo ya está solucionado');
    if (hallazgo.accionesCorrectivas.length > 0) {
      throw new BadRequestException('Este hallazgo tiene acciones correctivas; cierre mediante verificación de una acción ejecutada');
    }
    if (dto.accionCorrectivaId && !hallazgo.accionesCorrectivas.some((action) => action.id === dto.accionCorrectivaId)) {
      throw new BadRequestException('La acción correctiva no está vinculada a este hallazgo');
    }
    this.assertAuthorizedEvidenceUrls(hallazgo, dto.evidenciaUrls);
    const resolutionResponsible = await this.validateResolutionResponsible(
      dto.responsableId,
      dto.responsableTexto,
      dto.responsableCargo,
      empresaId,
      organizacionEmpresaId,
      hallazgo.inspeccion.establecimientoId,
    );
    const resolvedAt = new Date(dto.fechaResolucion);
    if (Number.isNaN(resolvedAt.getTime())) throw new BadRequestException('La fecha de resolución no es válida');
    await this.prisma.$transaction(async (tx) => {
      const changed = await tx.hallazgo.updateMany({
        where: { id, estado: hallazgo.estado },
        data: {
          estado: EstadoHallazgo.SOLUCIONADO,
          fechaResolucion: resolvedAt,
          descripcionSolucion: dto.descripcionSolucion,
          responsableResolucionId: dto.responsableId,
          responsableResolucionTexto: resolutionResponsible.responsableTexto,
          responsableResolucionCargo: resolutionResponsible.responsableCargo,
        },
      });
      if (changed.count !== 1) {
        throw new ConflictException('El hallazgo cambió de estado mientras se registraba la corrección');
      }
      await tx.hallazgoHistorial.create({
        data: {
          hallazgoId: id,
          tipo: TipoEventoHallazgo.CORRECCION_INMEDIATA,
          estadoAnterior: hallazgo.estado,
          estadoNuevo: EstadoHallazgo.SOLUCIONADO,
          descripcion: dto.descripcionSolucion,
          evidenciaUrls: dto.evidenciaUrls?.length ? JSON.stringify(dto.evidenciaUrls) : null,
          usuarioId,
          responsableId: dto.responsableId,
          responsableTexto: resolutionResponsible.responsableTexto,
          responsableCargo: resolutionResponsible.responsableCargo,
        },
      });
    });
    return this.findOne(id, empresaId, organizacionEmpresaId, rol === Rol.TECNICO ? usuarioId : undefined, accesoEmpresaId);
  }

  async verificarResolucion(
    id: string,
    dto: ResolverHallazgoDto,
    empresaId: string,
    organizacionEmpresaId: string,
    usuarioId: string,
    rol: Rol,
    accesoEmpresaId?: string,
  ) {
    const hallazgo = await this.findOne(id, empresaId, organizacionEmpresaId, rol === Rol.TECNICO ? usuarioId : undefined, accesoEmpresaId);
    this.assertCanResolve(hallazgo, usuarioId, rol);
    if (hallazgo.estado === EstadoHallazgo.SOLUCIONADO) throw new BadRequestException('El hallazgo ya está solucionado');
    const action = dto.accionCorrectivaId
      ? hallazgo.accionesCorrectivas.find((candidate) => candidate.id === dto.accionCorrectivaId)
      : hallazgo.accionesCorrectivas.find((candidate) => candidate.estado === 'RESUELTA');
    if (!action || action.estado !== 'RESUELTA' || hallazgo.accionesCorrectivas.some((candidate) => candidate.estado !== 'RESUELTA')) {
      throw new BadRequestException('La acción correctiva debe estar ejecutada antes de verificar el hallazgo');
    }
    this.assertAuthorizedEvidenceUrls(hallazgo, dto.evidenciaUrls);
    const resolutionResponsible = await this.validateResolutionResponsible(
      dto.responsableId,
      dto.responsableTexto,
      dto.responsableCargo,
      empresaId,
      organizacionEmpresaId,
      hallazgo.inspeccion.establecimientoId,
    );
    const resolvedAt = new Date(dto.fechaResolucion);
    if (Number.isNaN(resolvedAt.getTime())) throw new BadRequestException('La fecha de resolución no es válida');
    await this.prisma.$transaction(async (tx) => {
      const currentActions = await tx.accionCorrectiva.findMany({
        where: { hallazgoId: id },
        select: { id: true, estado: true },
      });
      if (!currentActions.length || currentActions.some((candidate) => candidate.estado !== 'RESUELTA')) {
        throw new ConflictException('Las acciones correctivas deben permanecer ejecutadas hasta completar la verificación');
      }
      if (!currentActions.some((candidate) => candidate.id === action.id && candidate.estado === 'RESUELTA')) {
        throw new ConflictException('La acción correctiva seleccionada cambió de estado');
      }
      const changed = await tx.hallazgo.updateMany({
        where: { id, estado: hallazgo.estado },
        data: {
          estado: EstadoHallazgo.SOLUCIONADO,
          fechaResolucion: resolvedAt,
          descripcionSolucion: dto.descripcionSolucion,
          responsableResolucionId: dto.responsableId,
          responsableResolucionTexto: resolutionResponsible.responsableTexto,
          responsableResolucionCargo: resolutionResponsible.responsableCargo,
        },
      });
      if (changed.count !== 1) {
        throw new ConflictException('El hallazgo cambió de estado mientras se verificaba la resolución');
      }
      await tx.hallazgoHistorial.create({
        data: {
          hallazgoId: id,
          tipo: TipoEventoHallazgo.VERIFICACION,
          estadoAnterior: hallazgo.estado,
          estadoNuevo: EstadoHallazgo.SOLUCIONADO,
          descripcion: dto.descripcionSolucion,
          evidenciaUrls: dto.evidenciaUrls?.length ? JSON.stringify(dto.evidenciaUrls) : null,
          accionCorrectivaId: action.id,
          usuarioId,
          responsableId: dto.responsableId,
          responsableTexto: resolutionResponsible.responsableTexto,
          responsableCargo: resolutionResponsible.responsableCargo,
        },
      });
    });
    return this.findOne(id, empresaId, organizacionEmpresaId, rol === Rol.TECNICO ? usuarioId : undefined, accesoEmpresaId);
  }

  async markInCorrectionInTransaction(tx: Prisma.TransactionClient, id: string, usuarioId: string, empresaId: string, organizacionEmpresaId?: string) {
    const hallazgo = await tx.hallazgo.findFirst({ where: { id, inspeccion: { empresaId, ...(organizacionEmpresaId && { organizacionEmpresaId }) } }, select: { id: true, estado: true } });
    if (!hallazgo) throw new NotFoundException('Hallazgo no encontrado');
    if (hallazgo.estado === EstadoHallazgo.SOLUCIONADO) throw new BadRequestException('No se puede crear una acción para un hallazgo solucionado');
    if (hallazgo.estado === EstadoHallazgo.EN_CORRECCION) return;

    const changed = await tx.hallazgo.updateMany({
      where: { id, estado: hallazgo.estado },
      data: { estado: EstadoHallazgo.EN_CORRECCION },
    });
    if (changed.count !== 1) {
      const current = await tx.hallazgo.findUnique({ where: { id }, select: { estado: true } });
      if (current?.estado === EstadoHallazgo.EN_CORRECCION) return;
      if (current?.estado === EstadoHallazgo.SOLUCIONADO) throw new ConflictException('No se puede crear una acción para un hallazgo solucionado');
      throw new ConflictException('El hallazgo cambió de estado mientras se registraba la acción correctiva');
    }
    await tx.hallazgoHistorial.create({
      data: {
        hallazgoId: id,
        tipo: TipoEventoHallazgo.CAMBIO_ESTADO,
        estadoAnterior: hallazgo.estado,
        estadoNuevo: EstadoHallazgo.EN_CORRECCION,
        descripcion: 'Se registró una acción correctiva; la solución queda pendiente de verificación',
        usuarioId,
      },
    });
  }

  async markInCorrection(id: string, usuarioId: string, empresaId: string, organizacionEmpresaId?: string) {
    await this.prisma.$transaction((tx) => this.markInCorrectionInTransaction(tx, id, usuarioId, empresaId, organizacionEmpresaId));
  }

  async reopenForActionInTransaction(tx: Prisma.TransactionClient, id: string, usuarioId: string, empresaId: string, organizacionEmpresaId?: string) {
    const hallazgo = await tx.hallazgo.findFirst({
      where: { id, inspeccion: { empresaId, ...(organizacionEmpresaId && { organizacionEmpresaId }) } },
      select: { id: true, estado: true },
    });
    if (!hallazgo) throw new NotFoundException('Hallazgo no encontrado');
    if (hallazgo.estado === EstadoHallazgo.EN_CORRECCION) return;

    const changed = await tx.hallazgo.updateMany({
      where: { id, estado: hallazgo.estado },
      data: { estado: EstadoHallazgo.EN_CORRECCION, fechaResolucion: null },
    });
    if (changed.count !== 1) {
      const current = await tx.hallazgo.findUnique({ where: { id }, select: { estado: true } });
      if (current?.estado === EstadoHallazgo.EN_CORRECCION) return;
      throw new ConflictException('El hallazgo cambió de estado mientras se reabría la acción correctiva');
    }
    await tx.hallazgoHistorial.create({
      data: {
        hallazgoId: id,
        tipo: TipoEventoHallazgo.CAMBIO_ESTADO,
        estadoAnterior: hallazgo.estado,
        estadoNuevo: EstadoHallazgo.EN_CORRECCION,
        descripcion: 'Se reabrió una acción correctiva; el hallazgo requiere una nueva verificación',
        usuarioId,
      },
    });
  }

  /**
   * Actualizar hallazgo
   */
  async update(id: string, updateHallazgoDto: UpdateHallazgoDto, empresaId?: string, organizacionEmpresaId?: string, usuarioId?: string, accesoEmpresaId?: string) {
    const hallazgo = await this.findOne(id, empresaId, organizacionEmpresaId, usuarioId, accesoEmpresaId);

    if (usuarioId && (hallazgo.inspeccion.asignadoA?.id ?? hallazgo.inspeccion.usuario?.id) !== usuarioId) {
      throw new NotFoundException('Hallazgo no encontrado');
    }

    // Solo editar si la inspección está en progreso
    if (hallazgo.inspeccion.estado !== EstadoInspeccion.EN_PROGRESO) {
      throw new BadRequestException(
        'No se puede editar un hallazgo de una inspección finalizada',
      );
    }

    return this.prisma.hallazgo.update({
      where: { id },
      data: updateHallazgoDto,
    });
  }

  /**
   * Eliminar hallazgo
   */
  async remove(id: string, empresaId?: string, organizacionEmpresaId?: string, usuarioId?: string, accesoEmpresaId?: string) {
    const hallazgo = await this.findOne(id, empresaId, organizacionEmpresaId, usuarioId, accesoEmpresaId);

    if (usuarioId && (hallazgo.inspeccion.asignadoA?.id ?? hallazgo.inspeccion.usuario?.id) !== usuarioId) {
      throw new NotFoundException('Hallazgo no encontrado');
    }

    // Solo eliminar si la inspección está en progreso
    if (hallazgo.inspeccion.estado !== EstadoInspeccion.EN_PROGRESO) {
      throw new BadRequestException(
        'No se puede eliminar un hallazgo de una inspección finalizada',
      );
    }

    // No eliminar si tiene acciones correctivas
    if (hallazgo.accionesCorrectivas.length > 0) {
      throw new BadRequestException(
        'No se puede eliminar un hallazgo que tiene acciones correctivas asociadas',
      );
    }

    await this.prisma.hallazgo.delete({
      where: { id },
    });

    return { message: 'Hallazgo eliminado exitosamente' };
  }

  /**
   * Obtener estadísticas de hallazgos
   */
  async getEstadisticas(empresaId: string, fechaDesde?: Date, fechaHasta?: Date, organizacionEmpresaId?: string) {
    const whereClause = {
      inspeccion: { empresaId, ...(organizacionEmpresaId && { organizacionEmpresaId }) },
      ...(fechaDesde && { createdAt: { gte: fechaDesde } }),
      ...(fechaHasta && { createdAt: { lte: fechaHasta } }),
    };

    const [total, porNivel, porEstado, conAcciones, sinAcciones] = await Promise.all([
      this.prisma.hallazgo.count({ where: whereClause }),
      this.prisma.hallazgo.groupBy({
        by: ['nivelRiesgo'],
        _count: true,
        where: whereClause,
      }),
      this.prisma.hallazgo.groupBy({
        by: ['estado'],
        _count: true,
        where: whereClause,
      }),
      this.prisma.hallazgo.count({
        where: { ...whereClause, accionesCorrectivas: { some: {} } },
      }),
      this.prisma.hallazgo.count({
        where: { ...whereClause, accionesCorrectivas: { none: {} } },
      }),
    ]);

    return {
      total,
      porNivel: porNivel.reduce(
        (acc, item) => {
          acc[item.nivelRiesgo] = item._count;
          return acc;
        },
        {} as Record<string, number>,
      ),
      porEstado: porEstado.reduce(
        (acc, item) => {
          acc[item.estado] = item._count;
          return acc;
        },
        {} as Record<string, number>,
      ),
      conAccionesCorrectivas: conAcciones,
      sinAccionesCorrectivas: sinAcciones,
    };
  }
}


