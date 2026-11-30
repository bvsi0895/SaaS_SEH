import {
  IsLatitude,
  IsLongitude,
  IsNumber,
  IsOptional,
  IsString,
  Length,
  Max,
  Min,
} from "class-validator";
import { ApiPropertyOptional } from "@nestjs/swagger";

export class UbicacionActividadDto {
  @ApiPropertyOptional({ example: -34.6037 })
  @IsOptional()
  @IsNumber()
  @IsLatitude()
  latitud?: number;

  @ApiPropertyOptional({ example: -58.3816 })
  @IsOptional()
  @IsNumber()
  @IsLongitude()
  longitud?: number;

  @ApiPropertyOptional({
    example: 8,
    description: "Precisión informada por el dispositivo, en metros.",
  })
  @IsOptional()
  @IsNumber()
  @Min(0)
  @Max(100000)
  precisionMetros?: number;

  @ApiPropertyOptional({
    description:
      "Motivo documentado cuando el dispositivo no pudo obtener GPS.",
  })
  @IsOptional()
  @IsString()
  @Length(1, 500)
  excepcion?: string;
}


