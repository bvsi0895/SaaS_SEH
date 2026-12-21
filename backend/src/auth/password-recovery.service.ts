import { BadRequestException, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { EventoSeguridad, Prisma, Rol } from '@prisma/client';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes, randomUUID } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { ConfirmPasswordResetDto, PasswordResetResponseDto, RequestPasswordResetDto } from './dto';
import { PasswordResetEmailService } from './password-reset-email.service';

const GENERIC_RESPONSE: PasswordResetResponseDto = {
  message: 'Si el correo corresponde a una cuenta activa, recibirás instrucciones para recuperar el acceso.',
};

@Injectable()
export class PasswordRecoveryService {
  private readonly logger = new Logger(PasswordRecoveryService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly config: ConfigService,
    private readonly resetEmail: PasswordResetEmailService,
  ) {}

  private hashToken(rawToken: string) {
    return createHash('sha256').update(rawToken, 'utf8').digest('hex');
  }

  private ttlMs() {
    const minutes = Number(this.config.get<string>('PASSWORD_RESET_TTL_MINUTES') || 60);
    return (Number.isInteger(minutes) && minutes >= 5 && minutes <= 1440 ? minutes : 60) * 60 * 1000;
  }

  private cooldownMs() {
    const seconds = Number(this.config.get<string>('PASSWORD_RESET_RESEND_COOLDOWN_SECONDS') || 60);
    return (Number.isInteger(seconds) && seconds >= 10 && seconds <= 3600 ? seconds : 60) * 1000;
  }

  private async audit(
    tx: Prisma.TransactionClient,
    usuarioId: string | null,
    evento: EventoSeguridad,
    metadata?: Prisma.InputJsonObject,
  ) {
    await tx.auditoriaSeguridad.create({
      data: {
        id: randomUUID(),
        usuarioId,
        evento,
        ...(metadata ? { metadata } : {}),
      },
    });
  }

  private async auditOutside(usuarioId: string | null, evento: EventoSeguridad, metadata?: Prisma.InputJsonObject) {
    try {
      await this.prisma.auditoriaSeguridad.create({
        data: {
          id: randomUUID(),
          usuarioId,
          evento,
          ...(metadata ? { metadata } : {}),
        },
      });
    } catch {
      this.logger.warn('No se pudo registrar un evento de seguridad de recuperación');
    }
  }

  private async dispatchResetEmail(request: { userId: string; email: string; nombre: string; tokenHash: string; rawToken: string }) {
    let sent = false;
    try {
      sent = await this.resetEmail.sendReset(request.email, request.nombre, request.rawToken);
    } catch {
      sent = false;
    }

    if (!sent) {
      try {
        await this.prisma.$transaction(async (tx) => {
          await tx.solicitudRecuperacionContrasena.updateMany({ where: { tokenHash: request.tokenHash, usadoEn: null }, data: { usadoEn: new Date() } });
          await this.audit(tx, request.userId, EventoSeguridad.RECUPERACION_ENVIO_FALLIDO);
        });
      } catch {
        this.logger.warn('No se pudo invalidar el token de recuperación cuyo correo falló');
      }
      this.logger.warn('No se pudo enviar un correo de recuperación; el token fue invalidado');
      return;
    }

    try {
      await this.prisma.$transaction((tx) => this.audit(tx, request.userId, EventoSeguridad.RECUPERACION_ENVIADA));
    } catch {
      this.logger.warn('No se pudo registrar el envío de recuperación');
    }
  }

  async requestPasswordReset(dto: RequestPasswordResetDto): Promise<PasswordResetResponseDto> {
    const email = dto.email.trim().toLowerCase();
    const request = await this.prisma.$transaction(async (tx) => {
      const user = await tx.usuario.findUnique({
        where: { email },
        select: {
          id: true,
          email: true,
          nombre: true,
          rol: true,
          empresaId: true,
          activo: true,
          requiereVerificacionEmail: true,
          emailVerificadoEn: true,
          empresa: { select: { activa: true } },
          administradoresSaaS: { where: { activo: true }, select: { id: true } },
        },
      });
      const hasActiveOperationalCompany = Boolean(user?.empresaId && user.empresa?.activa);
      const hasActiveGlobalAuthorization = Boolean(user && !user.empresaId && user.rol === Rol.ADMIN_SAAS && user.administradoresSaaS.length > 0);
      if (!user || !user.activo || (!hasActiveOperationalCompany && !hasActiveGlobalAuthorization) || (user.requiereVerificacionEmail && !user.emailVerificadoEn)) return null;

      // Serializa solicitudes por cuenta para que dos peticiones concurrentes
      // no emitan dos enlaces ni dejen dos tokens activos.
      await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${user.id}, 0))`);
      const recent = await tx.solicitudRecuperacionContrasena.findFirst({
        where: { usuarioId: user.id, creadoEn: { gt: new Date(Date.now() - this.cooldownMs()) } },
        select: { id: true },
      });
      if (recent) return null;

      const now = new Date();
      await tx.solicitudRecuperacionContrasena.updateMany({ where: { usuarioId: user.id, usadoEn: null }, data: { usadoEn: now } });
      const rawToken = randomBytes(32).toString('hex');
      const tokenHash = this.hashToken(rawToken);
      await tx.solicitudRecuperacionContrasena.create({
        data: {
          id: randomUUID(),
          usuarioId: user.id,
          tokenHash,
          expiraEn: new Date(now.getTime() + this.ttlMs()),
        },
      });
      await this.audit(tx, user.id, EventoSeguridad.RECUPERACION_SOLICITADA);
      return { userId: user.id, email: user.email, nombre: user.nombre, tokenHash, rawToken };
    });

    if (!request) return GENERIC_RESPONSE;

    // El correo no forma parte del tiempo de respuesta pública. Así, un SMTP
    // lento o caído no permite distinguir una cuenta existente de una ausente.
    void this.dispatchResetEmail(request);
    return GENERIC_RESPONSE;
  }

  async resetPassword(dto: ConfirmPasswordResetDto) {
    if (dto.password !== dto.passwordConfirmation) throw new BadRequestException('Las contraseñas no coinciden');

    const tokenHash = this.hashToken(dto.token);
    const candidate = await this.prisma.solicitudRecuperacionContrasena.findUnique({
      where: { tokenHash },
      select: { id: true, usuarioId: true, expiraEn: true, usadoEn: true },
    });
    if (!candidate) {
      await this.auditOutside(null, EventoSeguridad.RECUPERACION_TOKEN_INVALIDO);
      throw new BadRequestException('El enlace de recuperación no es válido o expiró');
    }

    const password = await bcrypt.hash(dto.password, 12);
    try {
      await this.prisma.$transaction(async (tx) => {
        await tx.$executeRaw(Prisma.sql`SELECT pg_advisory_xact_lock(hashtextextended(${candidate.usuarioId}, 0))`);
        const current = await tx.solicitudRecuperacionContrasena.findUnique({ where: { tokenHash } });
        const now = new Date();
        if (!current || current.usadoEn || current.expiraEn <= now) throw new BadRequestException('El enlace de recuperación no es válido o expiró');

        const consumed = await tx.solicitudRecuperacionContrasena.updateMany({
          where: { id: current.id, usadoEn: null, expiraEn: { gt: now } },
          data: { usadoEn: now },
        });
        if (consumed.count !== 1) throw new BadRequestException('El enlace de recuperación no es válido o expiró');

        await tx.usuario.update({
          where: { id: current.usuarioId },
          data: { password, tokenVersion: { increment: 1 }, refreshToken: null },
        });
        await tx.solicitudRecuperacionContrasena.updateMany({
          where: { usuarioId: current.usuarioId, usadoEn: null },
          data: { usadoEn: now },
        });
        await this.audit(tx, current.usuarioId, EventoSeguridad.RECUPERACION_COMPLETADA);
      });
    } catch (error) {
      if (error instanceof BadRequestException) {
        await this.auditOutside(candidate.usuarioId, EventoSeguridad.RECUPERACION_TOKEN_INVALIDO);
      }
      throw error;
    }

    return { message: 'Contraseña actualizada. Ya podés iniciar sesión.' };
  }
}
