import {
  IsDateString,
  IsEnum,
  IsOptional,
  IsString,
  IsUUID,
  Length,
  Matches,
} from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { FuenteActividadTecnica, TipoActividadTecnica } from "@prisma/client";

export class CreateActividadTecnicaDto {
  @ApiProperty({ enum: TipoActividadTecnica })
  @IsEnum(TipoActividadTecnica)
  tipo!: TipoActividadTecnica;

  @ApiProperty({ example: "550e8400-e29b-41d4-a716-446655440000" })
  @IsUUID("4")
  establecimientoId!: string;

  @ApiPropertyOptional({
    description:
      "Técnico autorizado; obligatorio al crear en nombre de otro usuario.",
  })
  @IsOptional()
  @IsUUID("4")
  tecnicoId?: string;

  @ApiPropertyOptional({
    description:
      "Inspección existente del mismo contexto, sin copiar ni modificar sus horas.",
  })
  @IsOptional()
  @IsUUID("4")
  inspeccionId?: string;

  @ApiPropertyOptional({ example: "2026-11-29T13:00:00.000Z" })
  @IsOptional()
  @IsDateString()
  fechaProgramada?: string;

  @ApiPropertyOptional({ example: "Juan Pérez" })
  @IsOptional()
  @IsString()
  @Length(1, 160)
  responsableSectorNombre?: string;

  @ApiPropertyOptional({ example: "Jefe de mantenimiento" })
  @IsOptional()
  @IsString()
  @Length(1, 160)
  responsableSectorCargo?: string;

  @ApiPropertyOptional({
    example: "Relevamiento de condiciones de orden y limpieza.",
  })
  @IsOptional()
  @IsString()
  @Length(1, 5000)
  descripcion?: string;

  @ApiPropertyOptional({
    example: "Se documentará el plan de acción con el responsable del sector.",
  })
  @IsOptional()
  @IsString()
  @Length(1, 5000)
  observaciones?: string;

  @ApiPropertyOptional({
    description: "Clave idempotente por consultora para sincronización futura.",
  })
  @IsOptional()
  @IsString()
  @Length(1, 120)
  @Matches(/^[A-Za-z0-9._:-]+$/)
  idempotencyKey?: string;

  @ApiPropertyOptional({
    enum: FuenteActividadTecnica,
    default: FuenteActividadTecnica.WEB,
  })
  @IsOptional()
  @IsEnum(FuenteActividadTecnica)
  fuenteRegistro?: FuenteActividadTecnica;
}


