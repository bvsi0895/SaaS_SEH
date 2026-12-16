import {
  Injectable,
  UnauthorizedException,
  ConflictException,
  BadRequestException,
  InternalServerErrorException,
  Logger,
  Optional,
} from '@nestjs/common';
import { JwtService } from '@nestjs/jwt';
import { ConfigService } from '@nestjs/config';
import * as bcrypt from 'bcrypt';
import { createHash, randomBytes, randomUUID, timingSafeEqual } from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { LoginDto, RegisterDto, AuthResponseDto, RegisterConsultoraDto, PublicRegistrationResponseDto, ResendVerificationDto } from './dto';
import { JwtPayload } from './strategies/jwt.strategy';
import { EstadoRelacionEmpresa, EstadoSuscripcionSaaS, EventoSuscripcionSaaS, Prisma, Rol, RolOrganizacion, TipoOrganizacion } from '@prisma/client';
import { TenancyService } from '../tenancy/tenancy.service';
import { SaasCommercialService } from '../saas/saas-commercial.service';
import { VerificationEmailService } from './verification-email.service';

type LegacyRegistrationContext = {
  empresaId: string;
  organizacionId: string;
  organizacionEmpresaId: string;
};

export const CURRENT_TERMS_VERSION = 'v1-preliminar-2026-12-01';
export const CURRENT_PRIVACY_VERSION = 'v1-preliminar-2026-12-01';
const PUBLIC_TRIAL_DAYS = 15;

@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private prisma: PrismaService,
    private jwtService: JwtService,
    private configService: ConfigService,
    private tenancy: TenancyService,
    @Optional() private commercial?: SaasCommercialService,
    @Optional() private verificationEmail?: VerificationEmailService,
  ) {}

  private commercialService() {
    if (!this.commercial) {
      throw new InternalServerErrorException('La validación comercial no está configurada');
    }
    return this.commercial;
  }

  private async activeSaasAdministrator(userId: string) {
    return this.prisma.administradorSaaS.findFirst({
      where: { usuarioId: userId, activo: true },
      select: { id: true },
    });
  }

  /**
   * Validar credenciales de usuario
   */
  async validateUser(email: string, password: string) {
    const usuario = await this.prisma.usuario.findUnique({
      where: { email: email.toLowerCase() },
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
      return null;
    }

    const passwordValid = await bcrypt.compare(password, usuario.password);

    if (!passwordValid) {
      return null;
    }

    if (!usuario.activo) {
      throw new UnauthorizedException('Usuario desactivado');
    }

    if (usuario.requiereVerificacionEmail && !usuario.emailVerificadoEn) {
      throw new UnauthorizedException('Verifique su correo electrónico antes de iniciar sesión');
    }

    if (usuario.empresaId) {
      if (!usuario.empresa || !usuario.empresa.activa) {
        throw new UnauthorizedException('Empresa desactivada');
      }
    } else if (usuario.rol !== Rol.ADMIN_SAAS || !(await this.activeSaasAdministrator(usuario.id))) {
      throw new UnauthorizedException('La identidad no tiene autorización de Administrador SaaS');
    }

    const { password: _, refreshToken: __, ...result } = usuario;
    return result;
  }

  /**
   * Login de usuario
   */
  async login(loginDto: LoginDto): Promise<AuthResponseDto> {
    const usuario = await this.validateUser(loginDto.email, loginDto.password);

    if (!usuario) {
      throw new UnauthorizedException('Credenciales inválidas');
    }

    // Generar tokens
    const context = usuario.empresaId
      ? await this.tenancy.resolveForUser(usuario.id, usuario.empresaId)
      : undefined;
    const tokens = await this.generateTokens(usuario, context);

    // Actualizar último acceso y guardar refresh token
    await this.prisma.usuario.update({
      where: { id: usuario.id },
      data: {
        ultimoAcceso: new Date(),
        refreshToken: this.hashRefreshToken(tokens.refreshToken),
      },
    });

    return {
      ...tokens,
      usuario: {
        id: usuario.id,
        email: usuario.email,
        nombre: usuario.nombre,
        apellido: usuario.apellido,
        rol: context?.rol ?? usuario.rol,
        rolOrganizacion: context?.rolOrganizacion,
        empresaId: usuario.empresaId,
        activo: usuario.activo,
      },
    };
  }

  /**
   * Registrar nuevo usuario
   */
  async register(registerDto: RegisterDto, legacyContext?: LegacyRegistrationContext): Promise<AuthResponseDto> {
    const empresaId = legacyContext?.empresaId || this.configService.get<string>('PUBLIC_REGISTRATION_EMPRESA_ID');
    const organizacionEmpresaId = legacyContext?.organizacionEmpresaId || this.configService.get<string>('PUBLIC_REGISTRATION_ORGANIZACION_EMPRESA_ID');
    if (!empresaId || !organizacionEmpresaId) {
      throw new BadRequestException('El registro público no está habilitado');
    }

    // Verificar que el email no existe
    const existingUser = await this.prisma.usuario.findUnique({
      where: { email: registerDto.email.toLowerCase() },
    });

    if (existingUser) {
      throw new ConflictException('El email ya está registrado');
    }

    // Verificar que la empresa existe y está activa
    const defaultContext = await this.prisma.organizacionEmpresa.findUnique({
      where: { id: organizacionEmpresaId },
      include: { empresa: true },
    });

    if (!defaultContext || defaultContext.empresaId !== empresaId || (legacyContext && defaultContext.organizacionId !== legacyContext.organizacionId)) {
      throw new BadRequestException('Empresa no encontrada');
    }

    if (!defaultContext.empresa.activa || defaultContext.estado !== EstadoRelacionEmpresa.ACTIVA) {
      throw new BadRequestException('Empresa desactivada');
    }

    // Hash de la contraseña
    const hashedPassword = await bcrypt.hash(registerDto.password, 10);

    // Crear la identidad y sus accesos dentro de la misma transacción que
    // reserva el cupo del plan comercial.
    const usuario = await this.prisma.$transaction(async (tx) => {
      await this.commercialService().assertCapacityInTransaction(tx, defaultContext.organizacionId, 'usuarios');
      const created = await tx.usuario.create({
        data: {
          email: registerDto.email.toLowerCase(),
          password: hashedPassword,
          nombre: registerDto.nombre,
          apellido: registerDto.apellido,
          rol: Rol.TECNICO,
          empresaId,
        },
      });

      const membership = await tx.organizacionMiembro.create({
        data: {
          id: randomUUID(),
          organizacionId: defaultContext.organizacionId,
          usuarioId: created.id,
          rol: RolOrganizacion.AUDITOR_ORGANIZACION,
          activa: true,
        },
      });

      await tx.accesoEmpresa.create({
        data: {
          id: randomUUID(),
          organizacionEmpresaId: defaultContext.id,
          organizacionMiembroId: membership.id,
          organizacionId: defaultContext.organizacionId,
          empresaId,
          rol: Rol.TECNICO,
          activo: true,
        },
      });
      return created;
    });

    // El registro legacy siempre crea una identidad operativa con empresa.
    if (!usuario.empresaId) throw new InternalServerErrorException('El usuario registrado no tiene empresa operativa');
    const context = await this.tenancy.resolveForUser(usuario.id, usuario.empresaId);
    const tokens = await this.generateTokens(usuario, context);

    // Guardar refresh token
    await this.prisma.usuario.update({
      where: { id: usuario.id },
      data: {
        refreshToken: this.hashRefreshToken(tokens.refreshToken),
      },
    });

    return {
      ...tokens,
      usuario: {
        id: usuario.id,
        email: usuario.email,
        nombre: usuario.nombre,
        apellido: usuario.apellido,
        rol: context.rol ?? usuario.rol,
        rolOrganizacion: context.rolOrganizacion,
        empresaId: usuario.empresaId,
        activo: usuario.activo,
      },
    };
  }

  private publicRegistrationMessage(): PublicRegistrationResponseDto {
    return { message: 'Si los datos son válidos, recibirás un correo para verificar tu cuenta.' };
  }

  private verificationTtlMs() {
    const minutes = Number(this.configService.get<string>('EMAIL_VERIFICATION_TTL_MINUTES') || 60);
    return (Number.isInteger(minutes) && minutes >= 5 && minutes <= 1440 ? minutes : 60) * 60 * 1000;
  }

  private verificationCooldownMs() {
    const seconds = Number(this.configService.get<string>('EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS') || 60);
    return (Number.isInteger(seconds) && seconds >= 10 && seconds <= 3600 ? seconds : 60) * 1000;
  }

  private hashVerificationToken(rawToken: string) {
    return createHash('sha256').update(rawToken, 'utf8').digest('hex');
  }

  private async createVerificationToken(tx: Prisma.TransactionClient, usuarioId: string) {
    const rawToken = randomBytes(32).toString('hex');
    const now = new Date();
    await tx.verificacionCorreo.updateMany({
      where: { usuarioId, usadoEn: null },
      data: { usadoEn: now },
    });
    await tx.verificacionCorreo.create({
      data: {
        id: randomUUID(),
        usuarioId,
        tokenHash: this.hashVerificationToken(rawToken),
        expiraEn: new Date(now.getTime() + this.verificationTtlMs()),
      },
    });
    return rawToken;
  }

  /** Registro separado del flujo legacy de técnicos: crea una consultora completa. */
  async registerConsultora(dto: RegisterConsultoraDto): Promise<PublicRegistrationResponseDto> {
    if (dto.password !== dto.passwordConfirmation) {
      throw new BadRequestException('Las contraseñas no coinciden');
    }

    const email = dto.email.trim().toLowerCase();
    const hashedPassword = await bcrypt.hash(dto.password, 12);
    let registration: { email: string; nombre: string; token: string } | null = null;

    try {
      registration = await this.prisma.$transaction(async (tx) => {
        const existing = await tx.usuario.findUnique({ where: { email }, select: { id: true } });
        // Respuesta pública uniforme: no confirmamos si una cuenta ya existe.
        if (existing) return null;

        const plan = await tx.planSaaS.findFirst({ where: { codigo: 'DEMO_15_DIAS', activo: true } });
        if (!plan) throw new BadRequestException('El registro de consultoras no está disponible');

        const now = new Date();
        const organization = await tx.organizacion.create({
          data: { id: randomUUID(), nombre: dto.nombreConsultora, tipo: TipoOrganizacion.CONSULTORA, emailContacto: email, activa: true },
        });
        const company = await tx.empresa.create({
          data: { id: randomUUID(), nombre: dto.nombreConsultora, email, activa: true },
        });
        const relation = await tx.organizacionEmpresa.create({
          data: { id: randomUUID(), organizacionId: organization.id, empresaId: company.id },
        });
        const user = await tx.usuario.create({
          data: {
            id: randomUUID(), email, password: hashedPassword, nombre: dto.nombre, apellido: dto.apellido,
            rol: Rol.ADMIN_EMPRESA, activo: false, empresaId: company.id,
            requiereVerificacionEmail: true, terminosAceptadosEn: now, privacidadAceptadaEn: now,
            terminosVersion: CURRENT_TERMS_VERSION, privacidadVersion: CURRENT_PRIVACY_VERSION,
          },
        });
        const member = await tx.organizacionMiembro.create({
          data: { id: randomUUID(), organizacionId: organization.id, usuarioId: user.id, rol: RolOrganizacion.OWNER, activa: true },
        });
        await tx.accesoEmpresa.create({
          data: {
            id: randomUUID(), organizacionEmpresaId: relation.id, organizacionMiembroId: member.id,
            organizacionId: organization.id, empresaId: company.id, rol: Rol.ADMIN_EMPRESA, activo: true,
          },
        });
        const subscription = await tx.suscripcionSaaS.create({
          data: {
            id: randomUUID(), organizacionId: organization.id, planId: plan.id,
            estado: EstadoSuscripcionSaaS.TRIAL, inicio: now, pruebaFinalizaEn: null,
            motivo: 'Prueba autogestionada pendiente de verificación',
          },
        });
        await tx.auditoriaSuscripcionSaaS.create({
          data: {
            id: randomUUID(), suscripcionId: subscription.id, organizacionId: organization.id,
            actorUsuarioId: user.id, evento: EventoSuscripcionSaaS.CREADA,
            estadoNuevo: EstadoSuscripcionSaaS.TRIAL, planNuevoId: plan.id,
            motivo: 'Prueba autogestionada pendiente de verificación',
          },
        });
        const token = await this.createVerificationToken(tx, user.id);
        return { email, nombre: dto.nombre, token };
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
        return this.publicRegistrationMessage();
      }
      throw error;
    }

    if (!registration) return this.publicRegistrationMessage();
    if (!this.verificationEmail) throw new InternalServerErrorException('El servicio de correo no está configurado');
    try {
      await this.verificationEmail.sendVerification(registration.email, registration.nombre, registration.token);
    } catch {
      await this.prisma.verificacionCorreo.updateMany({
        where: { tokenHash: this.hashVerificationToken(registration.token), usadoEn: null },
        data: { usadoEn: new Date() },
      });
      this.logger.warn('No se pudo enviar el correo de verificación; el reenvío quedó habilitado');
    }
    return this.publicRegistrationMessage();
  }

  private async startTrialAfterVerification(tx: Prisma.TransactionClient, usuarioId: string, verifiedAt: Date) {
    const membership = await tx.organizacionMiembro.findFirst({ where: { usuarioId, activa: true }, select: { organizacionId: true } });
    if (!membership) return;
    const subscription = await tx.suscripcionSaaS.findUnique({ where: { organizacionId: membership.organizacionId }, include: { plan: true } });
    if (!subscription || subscription.estado !== EstadoSuscripcionSaaS.TRIAL || subscription.pruebaFinalizaEn || subscription.plan.codigo !== 'DEMO_15_DIAS') return;
    const trialDays = Number(this.configService.get<string>('SAAS_TRIAL_DAYS') || PUBLIC_TRIAL_DAYS);
    const trialEnds = new Date(verifiedAt.getTime() + trialDays * 24 * 60 * 60 * 1000);
    await tx.suscripcionSaaS.update({
      where: { organizacionId: membership.organizacionId },
      data: { inicio: verifiedAt, pruebaFinalizaEn: trialEnds, motivo: 'Prueba autogestionada de 15 días' },
    });
    await tx.auditoriaSuscripcionSaaS.create({
      data: {
        id: randomUUID(), suscripcionId: subscription.id, organizacionId: membership.organizacionId,
        actorUsuarioId: usuarioId, evento: EventoSuscripcionSaaS.TRIAL_INICIADA,
        estadoNuevo: EstadoSuscripcionSaaS.TRIAL, planNuevoId: subscription.planId,
        motivo: 'Correo verificado; comienza la prueba autogestionada de 15 días',
      },
    });
  }

  async verifyEmail(rawToken: string) {
    const tokenHash = this.hashVerificationToken(rawToken);
    const candidate = await this.prisma.verificacionCorreo.findUnique({ where: { tokenHash } });
    const now = new Date();
    if (!candidate || candidate.usadoEn || candidate.expiraEn <= now) {
      throw new BadRequestException('El enlace de verificación no es válido o expiró');
    }

    await this.prisma.$transaction(async (tx) => {
      const consumed = await tx.verificacionCorreo.updateMany({
        where: { id: candidate.id, usadoEn: null, expiraEn: { gt: now } },
        data: { usadoEn: now },
      });
      if (consumed.count !== 1) throw new BadRequestException('El enlace de verificación no es válido o expiró');
      await tx.usuario.update({
        where: { id: candidate.usuarioId },
        data: { activo: true, emailVerificadoEn: now },
      });
      await this.startTrialAfterVerification(tx, candidate.usuarioId, now);
    });
    return { message: 'Correo verificado. Ya podés iniciar sesión.' };
  }

  async resendEmailVerification(dto: ResendVerificationDto): Promise<PublicRegistrationResponseDto> {
    const email = dto.email.trim().toLowerCase();
    const user = await this.prisma.usuario.findUnique({ where: { email }, select: { id: true, email: true, nombre: true, requiereVerificacionEmail: true, emailVerificadoEn: true } });
    if (!user || !user.requiereVerificacionEmail || user.emailVerificadoEn) return this.publicRegistrationMessage();

    const recent = await this.prisma.verificacionCorreo.findFirst({ where: { usuarioId: user.id, usadoEn: null, creadoEn: { gt: new Date(Date.now() - this.verificationCooldownMs()) } }, select: { id: true } });
    if (recent) return this.publicRegistrationMessage();

    const token = await this.prisma.$transaction((tx) => this.createVerificationToken(tx, user.id));
    if (this.verificationEmail) {
      try {
        await this.verificationEmail.sendVerification(user.email, user.nombre, token);
      } catch {
        await this.prisma.verificacionCorreo.updateMany({
          where: { tokenHash: this.hashVerificationToken(token), usadoEn: null },
          data: { usadoEn: new Date() },
        });
        this.logger.warn('No se pudo reenviar el correo de verificación; el token fue invalidado');
      }
    }
    return this.publicRegistrationMessage();
  }

  /**
   * Refrescar token de acceso
   */
  async refreshTokens(refreshToken: string): Promise<{ accessToken: string; refreshToken: string }> {
    let payload: JwtPayload;
    try {
      payload = await this.jwtService.verifyAsync<JwtPayload>(refreshToken, {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET') || this.configService.get<string>('JWT_SECRET'),
      });
    } catch {
      throw new UnauthorizedException('Token de refresco inválido o expirado');
    }

    if (payload.tokenType !== 'refresh' || !payload.jti || !payload.sub || typeof payload.tokenVersion !== 'number') {
      throw new UnauthorizedException('Token de refresco inválido');
    }

    const usuario = await this.prisma.usuario.findUnique({
      where: { id: payload.sub },
    });

    if (!usuario || !usuario.refreshToken || usuario.tokenVersion !== payload.tokenVersion) {
      throw new UnauthorizedException('Token de refresco revocado');
    }

    const refreshTokenMatches = await this.matchesRefreshToken(refreshToken, usuario.refreshToken);

    if (!refreshTokenMatches) {
      throw new UnauthorizedException('Token de refresco inválido');
    }

    // El contexto incluido en el refresh token no es autoridad por sí mismo:
    // se vuelve a resolver contra membresías, relación y acceso vigentes.
    // Esto preserva el contexto activo sin reactivar accesos revocados.
    let context: Awaited<ReturnType<TenancyService['resolveForUser']>> | undefined;
    if (usuario.empresaId) {
      try {
        context = await this.tenancy.resolveForUser(
          usuario.id,
          usuario.empresaId,
          payload.organizacionEmpresaId,
        );
      } catch {
        throw new UnauthorizedException('El contexto del token de refresco ya no está autorizado');
      }
    } else if (usuario.rol !== Rol.ADMIN_SAAS || !(await this.activeSaasAdministrator(usuario.id))) {
      throw new UnauthorizedException('La autorización de Administrador SaaS fue revocada');
    }

    const tokens = await this.generateTokens(usuario, context);

    await this.prisma.usuario.update({
      where: { id: usuario.id },
      data: {
        refreshToken: this.hashRefreshToken(tokens.refreshToken),
      },
    });

    return tokens;
  }

  /**
   * Cerrar sesión e invalidar todas las sesiones del usuario.
   *
   * La actualización única es atómica: cualquier access token o refresh
   * token emitido con la versión anterior queda revocado inmediatamente.
   */
  async logout(userId: string): Promise<void> {
    await this.prisma.usuario.update({
      where: { id: userId },
      data: {
        tokenVersion: { increment: 1 },
        refreshToken: null,
      },
    });
  }

  private hashRefreshToken(refreshToken: string): string {
    return createHash('sha256').update(refreshToken, 'utf8').digest('hex');
  }

  private async matchesRefreshToken(refreshToken: string, storedHash: string): Promise<boolean> {
    if (storedHash.startsWith('$2')) {
      // Compatibility with hashes created before full-token hashing was introduced.
      return bcrypt.compare(refreshToken, storedHash);
    }

    const presentedHash = Buffer.from(this.hashRefreshToken(refreshToken), 'utf8');
    const persistedHash = Buffer.from(storedHash, 'utf8');
    return presentedHash.length === persistedHash.length && timingSafeEqual(presentedHash, persistedHash);
  }

  /**
   * Generar access token y refresh token
   */
  private async generateTokens(
    usuario: { id: string; email: string; empresaId: string | null; rol: string; tokenVersion: number },
    resolvedContext?: Awaited<ReturnType<TenancyService['resolveForUser']>>,
  ) {
    const context = resolvedContext || (usuario.empresaId
      ? await this.tenancy.resolveForUser(usuario.id, usuario.empresaId)
      : undefined);
    const payload = {
      sub: usuario.id,
      email: usuario.email,
      empresaId: usuario.empresaId,
      rol: context?.rol ?? usuario.rol,
      tokenVersion: usuario.tokenVersion,
      ...(context?.organizacionEmpresaId ? { organizacionEmpresaId: context.organizacionEmpresaId } : {}),
    };

    const [accessToken, refreshToken] = await Promise.all([
      this.jwtService.signAsync({ ...payload, tokenType: 'access' as const, jti: randomUUID() }, {
        secret: this.configService.get<string>('JWT_SECRET'),
        expiresIn: this.configService.get<string>('JWT_EXPIRATION') || '7d',
      }),
      this.jwtService.signAsync({ ...payload, tokenType: 'refresh' as const, jti: randomUUID() }, {
        secret: this.configService.get<string>('JWT_REFRESH_SECRET') || this.configService.get<string>('JWT_SECRET'),
        expiresIn: '30d',
      }),
    ]);

    return { accessToken, refreshToken };
  }
}


