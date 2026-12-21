import { ApiProperty } from '@nestjs/swagger';
import { Transform } from 'class-transformer';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

const trimEmail = ({ value }: { value: unknown }) => typeof value === 'string' ? value.trim().toLowerCase() : value;

export class RequestPasswordResetDto {
  @ApiProperty({ example: 'ana@consultora.example' })
  @Transform(trimEmail)
  @IsEmail()
  @MaxLength(160)
  email!: string;
}

export class ConfirmPasswordResetDto {
  @ApiProperty({ description: 'Token recibido por correo; no se persiste ni se registra' })
  @IsString()
  @MinLength(32)
  @MaxLength(128)
  token!: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8, { message: 'La contraseña debe tener al menos 8 caracteres' })
  @MaxLength(128)
  password!: string;

  @ApiProperty({ minLength: 8 })
  @IsString()
  @MinLength(8, { message: 'La confirmación debe tener al menos 8 caracteres' })
  @MaxLength(128)
  passwordConfirmation!: string;
}

export class PasswordResetResponseDto {
  @ApiProperty({ example: 'Si el correo corresponde a una cuenta activa, recibirás instrucciones para recuperar el acceso.' })
  message!: string;
}
