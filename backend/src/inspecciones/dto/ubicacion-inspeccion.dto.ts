import { IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, Length, Max, Min } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UbicacionInspeccionDto {
  @ApiPropertyOptional({ example: -34.6037 })
  @IsOptional() @IsNumber() @IsLatitude() latitud?: number;
  @ApiPropertyOptional({ example: -58.3816 })
  @IsOptional() @IsNumber() @IsLongitude() longitud?: number;
  @ApiPropertyOptional({ example: 8 })
  @IsOptional() @IsNumber() @Min(0) @Max(100000) precisionMetros?: number;
  @ApiPropertyOptional({ description: 'Motivo documentado cuando no se pudo obtener GPS.' })
  @IsOptional() @IsString() @Length(1, 500) excepcion?: string;
}
