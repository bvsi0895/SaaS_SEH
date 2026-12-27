import { IsString, IsOptional, IsEnum, IsLatitude, IsLongitude, IsNumber, Length, Max, Min, MinLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';
import { EstadoInspeccion } from '@prisma/client';

export class UpdateInspeccionDto {
  @ApiPropertyOptional({
    example: 'Línea de producción 2',
    description: 'Sector o área',
  })
  @IsOptional()
  @IsString()
  @MinLength(2)
  sector?: string;

  @ApiPropertyOptional({
    example: 'Inspección mensual actualizada',
    description: 'Descripción',
  })
  @IsOptional()
  @IsString()
  descripcion?: string;

  @ApiPropertyOptional({
    example: 'Observaciones generales de la inspección',
    description: 'Observaciones finales',
  })
  @IsOptional()
  @IsString()
  observaciones?: string;
}

export class FinalizarInspeccionDto {
  @ApiPropertyOptional({
    example: 'Inspección completada sin novedades graves',
    description: 'Observaciones finales de la inspección',
  })
  @IsOptional()
  @IsString()
  observaciones?: string;

  @IsOptional() @IsNumber() @IsLatitude() latitud?: number;
  @IsOptional() @IsNumber() @IsLongitude() longitud?: number;
  @IsOptional() @IsNumber() @Min(0) @Max(100000) precisionMetros?: number;
  @IsOptional() @IsString() @Length(1, 500) excepcion?: string;
}
