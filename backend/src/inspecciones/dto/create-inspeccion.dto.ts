import {
  IsString,
  IsOptional,
  IsUUID,
  MinLength,
  IsNumber,
  IsLatitude,
  IsLongitude,
  IsDateString,
  Length,
  Max,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export class CreateInspeccionDto {
  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'ID del checklist a usar',
  })
  @IsUUID('4', { message: 'El ID de checklist debe ser un UUID válido' })
  checklistId: string;

  @ApiProperty({
    example: 'Línea de producción 2',
    description: 'Sector o área a inspeccionar',
  })
  @IsString()
  @MinLength(2, { message: 'El sector debe tener al menos 2 caracteres' })
  sector: string;

  @ApiProperty({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'Establecimiento autorizado donde se realizará la inspección',
  })
  @IsUUID('4', { message: 'El establecimiento debe ser un UUID válido' })
  establecimientoId: string;

  @ApiPropertyOptional({
    example: 'Inspección mensual de orden y limpieza',
    description: 'Descripción adicional de la inspección',
  })
  @IsOptional()
  @IsString()
  descripcion?: string;

  @ApiPropertyOptional({
    example: 'Nave 3, Sector B',
    description: 'Ubicación textual',
  })
  @IsOptional()
  @IsString()
  ubicacionTexto?: string;

  @ApiPropertyOptional({
    example: -34.6037,
    description: 'Latitud GPS',
  })
  @IsOptional()
  @IsNumber()
  @IsLatitude()
  latitud?: number;

  @ApiPropertyOptional({
    example: -58.3816,
    description: 'Longitud GPS',
  })
  @IsOptional()
  @IsNumber()
  @IsLongitude()
  longitud?: number;

  @ApiPropertyOptional({ example: 8, description: 'Precisión informada por el dispositivo, en metros.' })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100000)
  precisionMetros?: number;

  @ApiPropertyOptional({ description: 'Motivo documentado cuando no se pudo obtener GPS.' })
  @IsOptional()
  @IsString()
  @Length(1, 500)
  excepcion?: string;

  @ApiPropertyOptional({
    example: '2026-11-20T14:00:00.000Z',
    description: 'Fecha prevista para ejecutar la inspección',
  })
  @IsOptional()
  @IsDateString()
  fechaProgramada?: string;

  @ApiPropertyOptional({
    example: '550e8400-e29b-41d4-a716-446655440000',
    description: 'Técnico autorizado responsable. Si se omite, se asigna al creador.',
  })
  @IsOptional()
  @IsUUID('4')
  asignadoAId?: string;
}

