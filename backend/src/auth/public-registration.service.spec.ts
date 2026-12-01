import { BadRequestException, UnauthorizedException } from '@nestjs/common';
import { createHash } from 'crypto';
import * as bcrypt from 'bcrypt';
import { AuthService } from './auth.service';

jest.mock('bcrypt', () => ({ hash: jest.fn(), compare: jest.fn() }));

const dto = {
  nombreConsultora: 'Consultora PR38', nombre: 'Ana', apellido: 'Pérez', email: 'ana@pr38.test',
  password: 'Password123!', passwordConfirmation: 'Password123!', aceptaTerminos: true, aceptaPrivacidad: true,
};

describe('AuthService public consultora registration', () => {
  const config = { get: jest.fn((key: string) => ({ EMAIL_VERIFICATION_TTL_MINUTES: '60', EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS: '10' } as Record<string, string>)[key]) };
  const email = { sendVerification: jest.fn().mockResolvedValue(undefined) };
  const tenancy = { resolveForUser: jest.fn() };
  const jwt = { signAsync: jest.fn() };
  const prisma: any = {};
  let service: AuthService;

  beforeEach(() => {
    jest.clearAllMocks();
    (bcrypt.hash as jest.Mock).mockResolvedValue('hashed-password');
    service = new AuthService(prisma, jwt as never, config as never, tenancy as never, undefined, email as never);
  });

  it('creates an isolated owner, context and pending 15-day trial in one transaction', async () => {
    const tx = {
      usuario: { findUnique: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 'user-1' }) },
      organizacion: { create: jest.fn().mockResolvedValue({ id: 'org-1' }) },
      empresa: { create: jest.fn().mockResolvedValue({ id: 'company-1' }) },
      organizacionEmpresa: { create: jest.fn().mockResolvedValue({ id: 'relation-1' }) },
      organizacionMiembro: { create: jest.fn().mockResolvedValue({ id: 'member-1' }) },
      accesoEmpresa: { create: jest.fn() },
      planSaaS: { findFirst: jest.fn().mockResolvedValue({ id: 'demo-plan', codigo: 'DEMO_15_DIAS' }) },
      suscripcionSaaS: { create: jest.fn().mockResolvedValue({ id: 'subscription-1' }) },
      auditoriaSuscripcionSaaS: { create: jest.fn() },
      verificacionCorreo: { updateMany: jest.fn(), create: jest.fn() },
    };
    prisma.$transaction = jest.fn((callback: (client: unknown) => Promise<unknown>) => callback(tx));

    await service.registerConsultora(dto);

    expect(tx.organizacion.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ nombre: dto.nombreConsultora, tipo: 'CONSULTORA' }) }));
    expect(tx.organizacionMiembro.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ rol: 'OWNER' }) }));
    expect(tx.accesoEmpresa.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ rol: 'ADMIN_EMPRESA' }) }));
    expect(tx.suscripcionSaaS.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ planId: 'demo-plan', estado: 'TRIAL', pruebaFinalizaEn: null }) }));
    expect(tx.auditoriaSuscripcionSaaS.create).toHaveBeenCalledTimes(1);
    expect(email.sendVerification).toHaveBeenCalledWith(dto.email, dto.nombre, expect.stringMatching(/^[a-f0-9]{64}$/));
  });

  it('does not reveal duplicate emails or create another organization', async () => {
    const tx = { usuario: { findUnique: jest.fn().mockResolvedValue({ id: 'existing-user' }) } };
    prisma.$transaction = jest.fn((callback: (client: unknown) => Promise<unknown>) => callback(tx));

    const response = await service.registerConsultora(dto);

    expect(response.message).toContain('Si los datos son válidos');
    expect(email.sendVerification).not.toHaveBeenCalled();
  });

  it('consumes a verification token once and activates the user', async () => {
    const rawToken = 'a'.repeat(64);
    const prismaVerification = { id: 'verification-1', usuarioId: 'user-1', tokenHash: createHash('sha256').update(rawToken).digest('hex'), expiraEn: new Date(Date.now() + 60_000), usadoEn: null };
    prisma.verificacionCorreo = { findUnique: jest.fn().mockResolvedValue(prismaVerification) };
    const tx = {
      verificacionCorreo: { updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      usuario: { update: jest.fn() },
      organizacionMiembro: { findFirst: jest.fn().mockResolvedValue({ organizacionId: 'org-1' }) },
      suscripcionSaaS: {
        findUnique: jest.fn().mockResolvedValue({ id: 'subscription-1', organizacionId: 'org-1', planId: 'demo-plan', estado: 'TRIAL', pruebaFinalizaEn: null, plan: { codigo: 'DEMO_15_DIAS' } }),
        update: jest.fn(),
      },
      auditoriaSuscripcionSaaS: { create: jest.fn() },
    };
    prisma.$transaction = jest.fn((callback: (client: unknown) => Promise<unknown>) => callback(tx));

    await expect(service.verifyEmail(rawToken)).resolves.toEqual({ message: 'Correo verificado. Ya podés iniciar sesión.' });
    expect(tx.usuario.update).toHaveBeenCalledWith({ where: { id: 'user-1' }, data: expect.objectContaining({ activo: true, emailVerificadoEn: expect.any(Date) }) });
    expect(tx.suscripcionSaaS.update).toHaveBeenCalledWith(expect.objectContaining({ where: { organizacionId: 'org-1' }, data: expect.objectContaining({ inicio: expect.any(Date), pruebaFinalizaEn: expect.any(Date) }) }));
    expect(tx.auditoriaSuscripcionSaaS.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ evento: 'TRIAL_INICIADA' }) }));

    tx.verificacionCorreo.updateMany.mockResolvedValue({ count: 0 });
    await expect(service.verifyEmail(rawToken)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('blocks login before verification while preserving legacy users', async () => {
    prisma.usuario = { findUnique: jest.fn().mockResolvedValue({ id: 'user-1', email: dto.email, password: 'hash', nombre: 'Ana', apellido: 'Pérez', rol: 'ADMIN_EMPRESA', activo: true, requiereVerificacionEmail: true, emailVerificadoEn: null, empresaId: 'company-1', empresa: { id: 'company-1', nombre: dto.nombreConsultora, activa: true } }) };
    (bcrypt.compare as jest.Mock).mockResolvedValue(true);
    await expect(service.login({ email: dto.email, password: dto.password })).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
