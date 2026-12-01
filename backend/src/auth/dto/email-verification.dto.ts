import { ApiProperty } from '@nestjs/swagger';
import { IsEmail, IsString, MaxLength, MinLength } from 'class-validator';

export class VerifyEmailDto {
  @ApiProperty({ description: 'Token de un solo uso recibido por correo' })
  @IsString()
  @MinLength(32)
  @MaxLength(128)
  token!: string;
}

export class ResendVerificationDto {
  @ApiProperty({ example: 'ana@consultora.example' })
  @IsEmail()
  @MaxLength(160)
  email!: string;
}

export class PublicRegistrationResponseDto {
  @ApiProperty({ example: 'Si los datos son válidos, recibirás un correo para verificar tu cuenta.' })
  message!: string;
}
