import { IsBoolean, IsLatitude, IsLongitude, IsNumber, IsOptional, IsString, Max, MaxLength, Min } from 'class-validator';

export class CreateEstablecimientoDto {
  @IsString() @MaxLength(160) nombre!: string;
  @IsOptional() @IsString() @MaxLength(60) codigo?: string;
  @IsOptional() @IsString() @MaxLength(240) direccion?: string;
  @IsOptional() @IsString() @MaxLength(1000) sectores?: string;
  @IsOptional() @IsNumber() @IsLatitude() latitud?: number;
  @IsOptional() @IsNumber() @IsLongitude() longitud?: number;
  @IsOptional() @IsNumber() @Min(1) @Max(100000) radioMetros?: number;
}
export class UpdateEstablecimientoDto {
  @IsOptional() @IsString() @MaxLength(160) nombre?: string;
  @IsOptional() @IsString() @MaxLength(60) codigo?: string;
  @IsOptional() @IsString() @MaxLength(240) direccion?: string;
  @IsOptional() @IsString() @MaxLength(1000) sectores?: string;
  @IsOptional() @IsBoolean() activo?: boolean;
  @IsOptional() @IsNumber() @IsLatitude() latitud?: number;
  @IsOptional() @IsNumber() @IsLongitude() longitud?: number;
  @IsOptional() @IsNumber() @Min(1) @Max(100000) radioMetros?: number;
}
