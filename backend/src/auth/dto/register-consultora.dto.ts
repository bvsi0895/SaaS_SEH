import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { Equals, IsBoolean, IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

const trim = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim() : value;

export class RegisterConsultoraDto {
  @ApiProperty({ example: 'Consultora Seguridad Norte' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(160)
  nombreConsultora!: string;

  @ApiProperty({ example: 'Ana' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  nombre!: string;

  @ApiProperty({ example: 'Pérez' })
  @Transform(trim)
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  apellido!: string;

  @ApiProperty({ example: 'ana@consultora.example' })
  @Transform(({ value }) => typeof value === 'string' ? value.trim().toLowerCase() : value)
  @IsEmail()
  @MaxLength(160)
  email!: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  password!: string;

  @ApiProperty({ description: 'Debe coincidir con password' })
  @IsString()
  @MinLength(8)
  @MaxLength(128)
  passwordConfirmation!: string;

  @ApiProperty({ description: 'Aceptación de términos y condiciones' })
  @IsBoolean()
  @Equals(true, { message: 'Debe aceptar los términos y condiciones' })
  aceptaTerminos!: boolean;

  @ApiProperty({ description: 'Aceptación de la política de privacidad' })
  @IsBoolean()
  @Equals(true, { message: 'Debe aceptar la política de privacidad' })
  aceptaPrivacidad!: boolean;
}
