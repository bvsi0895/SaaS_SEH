import { ApiProperty } from '@nestjs/swagger';
import { Rol, RolOrganizacion } from '@prisma/client';
import { IsNotEmpty, IsString } from 'class-validator';

export class UsuarioResponseDto {
  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000' })
  id: string;

  @ApiProperty({ example: 'usuario@empresa.com' })
  email: string;

  @ApiProperty({ example: 'Juan' })
  nombre: string;

  @ApiProperty({ example: 'Pérez' })
  apellido: string;

  @ApiProperty({ enum: Rol, example: 'TECNICO' })
  rol: Rol;

  @ApiProperty({ enum: RolOrganizacion, required: false })
  rolOrganizacion?: RolOrganizacion;

  @ApiProperty({ example: '550e8400-e29b-41d4-a716-446655440000', nullable: true, required: false })
  empresaId: string | null;

  @ApiProperty({ example: true })
  activo: boolean;
}

export class AuthResponseDto {
  @ApiProperty({
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
    description: 'Token de acceso JWT',
  })
  accessToken: string;

  @ApiProperty({
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
    description: 'Token de refresco JWT',
  })
  refreshToken: string;

  @ApiProperty({
    type: UsuarioResponseDto,
    description: 'Datos del usuario autenticado',
  })
  usuario: UsuarioResponseDto;
}

export class RefreshTokenDto {
  @ApiProperty({
    example: 'eyJhbGciOiJIUzI1NiIsInR5cCI6IkpXVCJ9...',
    description: 'Token de refresco',
  })
  @IsString()
  @IsNotEmpty()
  refreshToken: string;
}
