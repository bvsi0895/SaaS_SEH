import {
  Body,
  BadRequestException,
  Controller,
  Get,
  Param,
  ParseUUIDPipe,
  Post,
  Res,
  Query,
  UploadedFile,
  UseInterceptors,
  UseGuards,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import type { Response } from "express";
import {
  ApiBearerAuth,
  ApiOperation,
  ApiQuery,
  ApiTags,
} from "@nestjs/swagger";
import {
  EstadoActividadTecnica,
  Rol,
  TipoActividadTecnica,
} from "@prisma/client";
import { CurrentUser } from "../auth/decorators/current-user.decorator";
import { Roles } from "../auth/decorators/roles.decorator";
import { JwtAuthGuard } from "../auth/guards/jwt-auth.guard";
import { RolesGuard } from "../auth/guards/roles.guard";
import { ActividadesTecnicasService } from "./actividades-tecnicas.service";
import {
  AddEvidenciaActividadDto,
  CreateActividadTecnicaDto,
  UbicacionActividadDto,
} from "./dto";

@ApiTags("actividades-tecnicas")
@ApiBearerAuth()
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(Rol.ADMIN_EMPRESA, Rol.SUPERVISOR, Rol.TECNICO)
@Controller("actividades-tecnicas")
export class ActividadesTecnicasController {
  constructor(private readonly service: ActividadesTecnicasService) {}

  @Get()
  @ApiOperation({ summary: "Listar actividades técnicas del contexto activo" })
  @ApiQuery({ name: "estado", enum: EstadoActividadTecnica, required: false })
  @ApiQuery({ name: "tipo", enum: TipoActividadTecnica, required: false })
  @ApiQuery({ name: "tecnicoId", required: false })
  @ApiQuery({ name: "establecimientoId", required: false })
  @ApiQuery({ name: "fechaDesde", required: false })
  @ApiQuery({ name: "fechaHasta", required: false })
  list(
    @CurrentUser("organizacionId") organizacionId: string,
    @CurrentUser("empresaId") empresaId: string,
    @CurrentUser("organizacionEmpresaId") organizacionEmpresaId: string,
    @CurrentUser("accesoEmpresaId") accesoEmpresaId: string,
    @CurrentUser("id") usuarioId: string,
    @CurrentUser("rol") rol: Rol,
    @Query("estado") estado?: EstadoActividadTecnica,
    @Query("tipo") tipo?: TipoActividadTecnica,
    @Query("tecnicoId") tecnicoId?: string,
    @Query("establecimientoId") establecimientoId?: string,
    @Query("fechaDesde") fechaDesde?: string,
    @Query("fechaHasta") fechaHasta?: string,
  ) {
    return this.service.list(
      {
        estado,
        tipo,
        tecnicoId,
        establecimientoId,
        fechaDesde: fechaDesde ? new Date(fechaDesde) : undefined,
        fechaHasta: fechaHasta ? new Date(fechaHasta) : undefined,
      },
      {
        organizacionId,
        empresaId,
        organizacionEmpresaId,
        accesoEmpresaId,
        usuarioId,
        rol,
      },
    );
  }

  @Post()
  @ApiOperation({ summary: "Programar una visita técnica" })
  create(
    @Body() dto: CreateActividadTecnicaDto,
    @CurrentUser("organizacionId") organizacionId: string,
    @CurrentUser("empresaId") empresaId: string,
    @CurrentUser("organizacionEmpresaId") organizacionEmpresaId: string,
    @CurrentUser("accesoEmpresaId") accesoEmpresaId: string,
    @CurrentUser("id") usuarioId: string,
    @CurrentUser("rol") rol: Rol,
  ) {
    return this.service.create(dto, {
      organizacionId,
      empresaId,
      organizacionEmpresaId,
      accesoEmpresaId,
      usuarioId,
      rol,
    });
  }

  @Get(":id")
  @ApiOperation({ summary: "Consultar una actividad técnica" })
  findOne(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser("organizacionId") organizacionId: string,
    @CurrentUser("empresaId") empresaId: string,
    @CurrentUser("organizacionEmpresaId") organizacionEmpresaId: string,
    @CurrentUser("accesoEmpresaId") accesoEmpresaId: string,
    @CurrentUser("id") usuarioId: string,
    @CurrentUser("rol") rol: Rol,
  ) {
    return this.service.findOne(id, {
      organizacionId,
      empresaId,
      organizacionEmpresaId,
      accesoEmpresaId,
      usuarioId,
      rol,
    });
  }

  @Get(":id/evidencias/:filename")
  @ApiOperation({ summary: "Obtener fotografía autorizada de una actividad técnica" })
  getEvidencePhoto(
    @Param("id", ParseUUIDPipe) id: string,
    @Param("filename") filename: string,
    @CurrentUser("organizacionId") organizacionId: string,
    @CurrentUser("empresaId") empresaId: string,
    @CurrentUser("organizacionEmpresaId") organizacionEmpresaId: string,
    @CurrentUser("accesoEmpresaId") accesoEmpresaId: string,
    @CurrentUser("id") usuarioId: string,
    @CurrentUser("rol") rol: Rol,
    @Res() response: Response,
  ) {
    return this.service.getEvidencePhoto(id, filename, {
      organizacionId,
      empresaId,
      organizacionEmpresaId,
      accesoEmpresaId,
      usuarioId,
      rol,
    }).then((photo) => response.type(filename).send(photo));
  }

  @Post(":id/iniciar")
  @ApiOperation({
    summary: "Iniciar una actividad técnica y registrar su hora de servidor",
  })
  start(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() location: UbicacionActividadDto,
    @CurrentUser("organizacionId") organizacionId: string,
    @CurrentUser("empresaId") empresaId: string,
    @CurrentUser("organizacionEmpresaId") organizacionEmpresaId: string,
    @CurrentUser("accesoEmpresaId") accesoEmpresaId: string,
    @CurrentUser("id") usuarioId: string,
    @CurrentUser("rol") rol: Rol,
  ) {
    return this.service.start(id, location, {
      organizacionId,
      empresaId,
      organizacionEmpresaId,
      accesoEmpresaId,
      usuarioId,
      rol,
    });
  }

  @Post(":id/finalizar")
  @ApiOperation({
    summary: "Finalizar una actividad técnica y registrar su hora de servidor",
  })
  finish(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() location: UbicacionActividadDto,
    @CurrentUser("organizacionId") organizacionId: string,
    @CurrentUser("empresaId") empresaId: string,
    @CurrentUser("organizacionEmpresaId") organizacionEmpresaId: string,
    @CurrentUser("accesoEmpresaId") accesoEmpresaId: string,
    @CurrentUser("id") usuarioId: string,
    @CurrentUser("rol") rol: Rol,
  ) {
    return this.service.finish(id, location, {
      organizacionId,
      empresaId,
      organizacionEmpresaId,
      accesoEmpresaId,
      usuarioId,
      rol,
    });
  }

  @Post(":id/cancelar")
  @ApiOperation({ summary: "Cancelar una actividad técnica" })
  cancel(
    @Param("id", ParseUUIDPipe) id: string,
    @CurrentUser("organizacionId") organizacionId: string,
    @CurrentUser("empresaId") empresaId: string,
    @CurrentUser("organizacionEmpresaId") organizacionEmpresaId: string,
    @CurrentUser("accesoEmpresaId") accesoEmpresaId: string,
    @CurrentUser("id") usuarioId: string,
    @CurrentUser("rol") rol: Rol,
  ) {
    return this.service.cancel(id, {
      organizacionId,
      empresaId,
      organizacionEmpresaId,
      accesoEmpresaId,
      usuarioId,
      rol,
    });
  }

  @Post(":id/evidencias")
  @ApiOperation({
    summary:
      "Registrar una referencia de evidencia ya cargada por el mecanismo autorizado",
  })
  addEvidence(
    @Param("id", ParseUUIDPipe) id: string,
    @Body() dto: AddEvidenciaActividadDto,
    @CurrentUser("organizacionId") organizacionId: string,
    @CurrentUser("empresaId") empresaId: string,
    @CurrentUser("organizacionEmpresaId") organizacionEmpresaId: string,
    @CurrentUser("accesoEmpresaId") accesoEmpresaId: string,
    @CurrentUser("id") usuarioId: string,
    @CurrentUser("rol") rol: Rol,
  ) {
    return this.service.addEvidence(id, dto, {
      organizacionId,
      empresaId,
      organizacionEmpresaId,
      accesoEmpresaId,
      usuarioId,
      rol,
    });
  }

  @Post(":id/evidencias/foto")
  @UseInterceptors(FileInterceptor("file", {
    storage: memoryStorage(),
    limits: { fileSize: 5 * 1024 * 1024 },
    fileFilter: (_request, file, callback) => {
      const allowed = new Set(["image/jpeg", "image/png", "image/webp"]);
      callback(null, allowed.has(file.mimetype) && /\.(jpe?g|png|webp)$/i.test(file.originalname));
    },
  }))
  @ApiOperation({ summary: "Subir fotografía de una actividad técnica" })
  uploadEvidencePhoto(
    @Param("id", ParseUUIDPipe) id: string,
    @Body("descripcion") descripcion: string | undefined,
    @UploadedFile() file: { buffer: Buffer; originalname: string; mimetype: string } | undefined,
    @CurrentUser("organizacionId") organizacionId: string,
    @CurrentUser("empresaId") empresaId: string,
    @CurrentUser("organizacionEmpresaId") organizacionEmpresaId: string,
    @CurrentUser("accesoEmpresaId") accesoEmpresaId: string,
    @CurrentUser("id") usuarioId: string,
    @CurrentUser("rol") rol: Rol,
  ) {
    if (!file) throw new BadRequestException("Se requiere una imagen JPG, PNG o WEBP");
    return this.service.addEvidencePhoto(id, file, descripcion, { organizacionId, empresaId, organizacionEmpresaId, accesoEmpresaId, usuarioId, rol });
  }
}


