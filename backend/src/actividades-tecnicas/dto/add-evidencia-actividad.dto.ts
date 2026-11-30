import { IsEnum, IsOptional, IsString, Length } from "class-validator";
import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { TipoEvidenciaActividad } from "@prisma/client";

export class AddEvidenciaActividadDto {
  @ApiProperty({ enum: TipoEvidenciaActividad })
  @IsEnum(TipoEvidenciaActividad)
  tipo!: TipoEvidenciaActividad;

  @ApiProperty({
    description:
      "Referencia interna emitida por el mecanismo de carga autorizado.",
  })
  @IsString()
  @Length(1, 500)
  referencia!: string;

  @ApiPropertyOptional()
  @IsOptional()
  @IsString()
  @Length(1, 1000)
  descripcion?: string;
}


