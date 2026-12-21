import { Injectable, UnauthorizedException } from '@nestjs/common';
import { PassportStrategy } from '@nestjs/passport';
import { ExtractJwt, Strategy } from 'passport-jwt';
import { ConfigService } from '@nestjs/config';
import { PrismaService } from '../../prisma/prisma.service';

export interface JwtPayload {
  sub: string; // userId
  email: string;
  empresaId: string | null;
  rol: string;
  tokenVersion: number;
  tokenType: 'access' | 'refresh';
  jti: string;
  organizacionEmpresaId?: string;
}

/**
 * Estrategia JWT para Passport
 * Valida tokens JWT y carga el usuario correspondiente
 */
@Injectable()
export class JwtStrategy extends PassportStrategy(Strategy) {
  constructor(
    private configService: ConfigService,
    private prisma: PrismaService,
  ) {
    super({
      jwtFromRequest: ExtractJwt.fromAuthHeaderAsBearerToken(),
      ignoreExpiration: false,
      secretOrKey: configService.get<string>('JWT_SECRET'),
    });
  }

  async validate(payload: JwtPayload) {
    if (payload.tokenType !== 'access' || !payload.jti) {
      throw new UnauthorizedException('Tipo de token inválido');
    }

    // Buscar usuario en la base de datos
    const usuario = await this.prisma.usuario.findUnique({
      where: { id: payload.sub },
      include: {
        empresa: {
          select: {
            id: true,
            nombre: true,
            activa: true,
          },
        },
      },
    });

    if (!usuario) {
      throw new UnauthorizedException('Usuario no encontrado');
    }

    const saasAdministrator = usuario.empresaId === null
      ? await this.prisma.administradorSaaS.findFirst({
        where: { usuarioId: usuario.id, activo: true },
        select: { id: true },
      })
      : null;

    if (!usuario.empresaId && (!saasAdministrator || usuario.rol !== 'ADMIN_SAAS')) {
      throw new UnauthorizedException('La identidad no tiene un contexto operativo ni autorización SaaS');
    }

    if (payload.tokenVersion !== usuario.tokenVersion) {
      throw new UnauthorizedException('Token invalidado; vuelva a iniciar sesión');
    }

    if (!usuario.activo) {
      throw new UnauthorizedException('Usuario desactivado');
    }

    if (usuario.requiereVerificacionEmail && !usuario.emailVerificadoEn) {
      throw new UnauthorizedException('Verifique su correo electrónico antes de acceder');
    }

    if (usuario.empresaId && (!usuario.empresa || !usuario.empresa.activa)) {
      throw new UnauthorizedException('Empresa desactivada');
    }

    // Retornar usuario sin password. El contexto operativo se resuelve en
    // JwtAuthGuard, después de leer X-Organizacion-Empresa-Id. No se debe
    // bloquear aquí por el vínculo que quedó embebido en un JWT antiguo:
    // revocar una consultora no revoca el resto de accesos del usuario.
    const { password, refreshToken, ...result } = usuario;
    return {
      ...result,
      rol: saasAdministrator ? 'ADMIN_SAAS' : result.rol,
      esAdministradorSaaS: Boolean(saasAdministrator),
    };
  }
}
