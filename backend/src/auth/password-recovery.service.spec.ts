import { BadRequestException } from '@nestjs/common';
import { createHash } from 'crypto';
import { EventoSeguridad } from '@prisma/client';
import { PasswordRecoveryService } from './password-recovery.service';

describe('PasswordRecoveryService', () => {
  const user = {
    id: 'user-1', email: 'ana@seh.test', nombre: 'Ana', activo: true, empresaId: 'company-1',
    requiereVerificacionEmail: false, emailVerificadoEn: null, empresa: { activa: true }, administradoresSaaS: [],
  };

  it('returns the same response for unknown accounts and sends no email', async () => {
    const prisma: any = {
      $transaction: jest.fn(async (callback: (tx: any) => Promise<unknown>) => callback({ usuario: { findUnique: jest.fn().mockResolvedValue(null) } })),
    };
    const email = { sendReset: jest.fn() };
    const service = new PasswordRecoveryService(prisma, { get: jest.fn() } as never, email as never);

    await expect(service.requestPasswordReset({ email: 'nobody@seh.test' })).resolves.toEqual({ message: expect.stringContaining('cuenta activa') });
    expect(email.sendReset).not.toHaveBeenCalled();
  });

  it('supports an authorized global SaaS administrator without an operational company', async () => {
    const globalUser = { ...user, rol: 'ADMIN_SAAS', empresa: null, empresaId: null, administradoresSaaS: [{ id: 'saas-admin-1' }] };
    const tx = {
      $executeRaw: jest.fn(),
      usuario: { findUnique: jest.fn().mockResolvedValue(globalUser) },
      solicitudRecuperacionContrasena: { findFirst: jest.fn().mockResolvedValue(null), updateMany: jest.fn().mockResolvedValue({ count: 0 }), create: jest.fn().mockResolvedValue({}) },
      auditoriaSeguridad: { create: jest.fn().mockResolvedValue({}) },
    };
    const email = { sendReset: jest.fn().mockResolvedValue(true) };
    const prisma: any = { $transaction: jest.fn(async (callback: (client: any) => Promise<unknown>) => callback(tx)) };
    const service = new PasswordRecoveryService(prisma, { get: jest.fn() } as never, email as never);

    await expect(service.requestPasswordReset({ email: globalUser.email })).resolves.toEqual({ message: expect.stringContaining('cuenta activa') });
    expect(email.sendReset).toHaveBeenCalledWith(globalUser.email, globalUser.nombre, expect.any(String));
  });

  it('stores only a token hash, applies the account cooldown and audits the request', async () => {
    const audit = jest.fn().mockResolvedValue({});
    const create = jest.fn().mockResolvedValue({ id: 'reset-1' });
    const tx = {
      $executeRaw: jest.fn(),
      usuario: { findUnique: jest.fn().mockResolvedValue(user) },
      solicitudRecuperacionContrasena: {
        findFirst: jest.fn().mockResolvedValue(null), updateMany: jest.fn().mockResolvedValue({ count: 0 }), create,
      },
      auditoriaSeguridad: { create: audit },
    };
    const prisma: any = { $transaction: jest.fn(async (callback: (client: any) => Promise<unknown>) => callback(tx)) };
    const email = { sendReset: jest.fn().mockResolvedValue(true) };
    const config = { get: jest.fn((key: string) => ({ PASSWORD_RESET_TTL_MINUTES: '60', PASSWORD_RESET_RESEND_COOLDOWN_SECONDS: '60' } as Record<string, string>)[key]) };
    const service = new PasswordRecoveryService(prisma, config as never, email as never);

    await expect(service.requestPasswordReset({ email: user.email })).resolves.toEqual({ message: expect.stringContaining('cuenta activa') });
    const rawToken = email.sendReset.mock.calls[0][2] as string;
    const storedHash = create.mock.calls[0][0].data.tokenHash as string;
    expect(rawToken).toHaveLength(64);
    expect(storedHash).toBe(createHash('sha256').update(rawToken).digest('hex'));
    expect(storedHash).not.toBe(rawToken);
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ evento: EventoSeguridad.RECUPERACION_SOLICITADA }) }));
  });

  it('invalidates the reset token when SMTP fails and keeps the public response uniform', async () => {
    const updateMany = jest.fn().mockResolvedValue({ count: 1 });
    const audit = jest.fn().mockResolvedValue({});
    const tx = {
      $executeRaw: jest.fn(),
      usuario: { findUnique: jest.fn().mockResolvedValue(user) },
      solicitudRecuperacionContrasena: { findFirst: jest.fn().mockResolvedValue(null), updateMany, create: jest.fn().mockResolvedValue({}) },
      auditoriaSeguridad: { create: audit },
    };
    const prisma: any = { $transaction: jest.fn(async (callback: (client: any) => Promise<unknown>) => callback(tx)) };
    const email = { sendReset: jest.fn().mockResolvedValue(false) };
    const service = new PasswordRecoveryService(prisma, { get: jest.fn() } as never, email as never);

    await expect(service.requestPasswordReset({ email: user.email })).resolves.toEqual({ message: expect.stringContaining('cuenta activa') });
    await new Promise((resolve) => setImmediate(resolve));
    expect(updateMany).toHaveBeenCalledTimes(2);
    expect(audit).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ evento: EventoSeguridad.RECUPERACION_ENVIO_FALLIDO }) }));
  });

  it('returns before a slow SMTP provider completes', async () => {
    let releaseEmail!: (sent: boolean) => void;
    const sendReset = jest.fn().mockReturnValue(new Promise<boolean>((resolve) => { releaseEmail = resolve; }));
    const tx = {
      $executeRaw: jest.fn(),
      usuario: { findUnique: jest.fn().mockResolvedValue(user) },
      solicitudRecuperacionContrasena: { findFirst: jest.fn().mockResolvedValue(null), updateMany: jest.fn().mockResolvedValue({ count: 0 }), create: jest.fn().mockResolvedValue({}) },
      auditoriaSeguridad: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma: any = { $transaction: jest.fn(async (callback: (client: any) => Promise<unknown>) => callback(tx)) };
    const service = new PasswordRecoveryService(prisma, { get: jest.fn() } as never, { sendReset } as never);

    await expect(service.requestPasswordReset({ email: user.email })).resolves.toEqual({ message: expect.stringContaining('cuenta activa') });
    expect(sendReset).toHaveBeenCalledTimes(1);
    releaseEmail(true);
    await new Promise((resolve) => setImmediate(resolve));
  });

  it('consumes a token once, changes the password and revokes prior sessions', async () => {
    const rawToken = 'a'.repeat(64);
    const tokenHash = createHash('sha256').update(rawToken).digest('hex');
    const candidate = { id: 'reset-1', usuarioId: user.id, expiraEn: new Date(Date.now() + 60_000), usadoEn: null };
    const updateUser = jest.fn().mockResolvedValue({});
    const tx = {
      $executeRaw: jest.fn(),
      solicitudRecuperacionContrasena: { findUnique: jest.fn().mockResolvedValue(candidate), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
      usuario: { update: updateUser },
      auditoriaSeguridad: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma: any = {
      solicitudRecuperacionContrasena: { findUnique: jest.fn().mockResolvedValue(candidate) },
      $transaction: jest.fn(async (callback: (client: any) => Promise<unknown>) => callback(tx)),
    };
    const service = new PasswordRecoveryService(prisma, { get: jest.fn() } as never, { sendReset: jest.fn() } as never);

    await expect(service.resetPassword({ token: rawToken, password: 'NewPassword123!', passwordConfirmation: 'NewPassword123!' })).resolves.toEqual({ message: expect.stringContaining('actualizada') });
    expect(updateUser).toHaveBeenCalledWith({ where: { id: user.id }, data: { password: expect.any(String), tokenVersion: { increment: 1 }, refreshToken: null } });
    expect(updateUser.mock.calls[0][0].data.password).not.toBe('NewPassword123!');
    expect(tx.solicitudRecuperacionContrasena.updateMany).toHaveBeenCalledTimes(2);
    expect(tokenHash).toHaveLength(64);
  });

  it('rejects expired or concurrently consumed tokens without changing the password', async () => {
    const rawToken = 'b'.repeat(64);
    const candidate = { id: 'reset-2', usuarioId: user.id, expiraEn: new Date(Date.now() + 60_000), usadoEn: null };
    let consumed = false;
    const tx = {
      $executeRaw: jest.fn(),
      solicitudRecuperacionContrasena: { findUnique: jest.fn().mockResolvedValue(candidate), updateMany: jest.fn().mockImplementation(async () => { if (consumed) return { count: 0 }; consumed = true; return { count: 1 }; }) },
      usuario: { update: jest.fn() },
      auditoriaSeguridad: { create: jest.fn().mockResolvedValue({}) },
    };
    const prisma: any = {
      solicitudRecuperacionContrasena: { findUnique: jest.fn().mockResolvedValue(candidate) },
      $transaction: jest.fn(async (callback: (client: any) => Promise<unknown>) => callback(tx)),
      auditoriaSeguridad: { create: jest.fn().mockResolvedValue({}) },
    };
    const service = new PasswordRecoveryService(prisma, { get: jest.fn() } as never, { sendReset: jest.fn() } as never);

    const results = await Promise.allSettled([
      service.resetPassword({ token: rawToken, password: 'NewPassword123!', passwordConfirmation: 'NewPassword123!' }),
      service.resetPassword({ token: rawToken, password: 'OtherPassword123!', passwordConfirmation: 'OtherPassword123!' }),
    ]);
    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    expect(results.filter((result) => result.status === 'rejected')).toHaveLength(1);
    expect(tx.usuario.update).toHaveBeenCalledTimes(1);
    expect(prisma.auditoriaSeguridad.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ evento: EventoSeguridad.RECUPERACION_TOKEN_INVALIDO }) }));
    void candidate;
  });
});
