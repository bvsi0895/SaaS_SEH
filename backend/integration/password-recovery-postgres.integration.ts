import { strict as assert } from 'node:assert';
import { createHash, randomUUID } from 'crypto';
import * as bcrypt from 'bcrypt';
import { EventoSeguridad, PrismaClient, Rol } from '@prisma/client';
import { PasswordRecoveryService } from '../src/auth/password-recovery.service';

const prisma = new PrismaClient();
const config = { get: (key: string) => ({ PASSWORD_RESET_TTL_MINUTES: '60', PASSWORD_RESET_RESEND_COOLDOWN_SECONDS: '10' } as Record<string, string>)[key] };
const smtpMessages: Array<{ email: string; token: string }> = [];
const resetEmail = { sendReset: async (email: string, _nombre: string, token: string) => { smtpMessages.push({ email, token }); return true; } };
const service = new PasswordRecoveryService(prisma as never, config as never, resetEmail as never);
const ids = { company: randomUUID(), user: randomUUID() };
const email = `pr41-${randomUUID()}@seh.test`;

async function cleanup() {
  await prisma.auditoriaSeguridad.deleteMany({ where: { usuarioId: ids.user } });
  await prisma.solicitudRecuperacionContrasena.deleteMany({ where: { usuarioId: ids.user } });
  await prisma.usuario.deleteMany({ where: { id: ids.user } });
  await prisma.empresa.deleteMany({ where: { id: ids.company } });
}

async function main() {
  await cleanup();
  try {
    await prisma.empresa.create({ data: { id: ids.company, nombre: 'PR41 Recuperación', activa: true } });
    await prisma.usuario.create({ data: { id: ids.user, email, password: await bcrypt.hash('OldPassword123!', 10), nombre: 'Ana', apellido: 'PR41', rol: Rol.ADMIN_EMPRESA, empresaId: ids.company, activo: true } });

    const unknown = await service.requestPasswordReset({ email: `missing-${randomUUID()}@seh.test` });
    const first = await service.requestPasswordReset({ email });
    assert.equal(first.message, unknown.message, 'la respuesta pública no debe enumerar cuentas');
    assert.equal(smtpMessages.length, 1);
    const firstToken = smtpMessages[0].token;
    const stored = await prisma.solicitudRecuperacionContrasena.findFirstOrThrow({ where: { usuarioId: ids.user } });
    assert.notEqual(stored.tokenHash, firstToken, 'el token crudo no debe persistirse');
    assert.equal(stored.tokenHash, createHash('sha256').update(firstToken).digest('hex'));

    await service.requestPasswordReset({ email });
    assert.equal(smtpMessages.length, 1, 'el cooldown por cuenta debe evitar envíos duplicados');

    await service.resetPassword({ token: firstToken, password: 'NewPassword123!', passwordConfirmation: 'NewPassword123!' });
    const changed = await prisma.usuario.findUniqueOrThrow({ where: { id: ids.user } });
    assert.equal(changed.tokenVersion, 1, 'el cambio debe invalidar access tokens anteriores');
    assert.equal(changed.refreshToken, null, 'el cambio debe invalidar el refresh token');
    assert.equal(await bcrypt.compare('NewPassword123!', changed.password), true);
    assert.equal((await prisma.solicitudRecuperacionContrasena.findUniqueOrThrow({ where: { tokenHash: stored.tokenHash } })).usadoEn !== null, true);
    assert.ok(await prisma.auditoriaSeguridad.findFirst({ where: { usuarioId: ids.user, evento: EventoSeguridad.RECUPERACION_COMPLETADA } }));
    await assert.rejects(service.resetPassword({ token: firstToken, password: 'AnotherPassword123!', passwordConfirmation: 'AnotherPassword123!' }));

    const concurrentUserId = randomUUID();
    await prisma.usuario.create({ data: { id: concurrentUserId, email: `concurrent-${randomUUID()}@seh.test`, password: await bcrypt.hash('OldPassword123!', 10), nombre: 'Concurrente', apellido: 'PR41', rol: Rol.ADMIN_EMPRESA, empresaId: ids.company, activo: true } });
    const concurrentEmail = await prisma.usuario.findUniqueOrThrow({ where: { id: concurrentUserId }, select: { email: true } });
    const before = smtpMessages.length;
    await Promise.all([service.requestPasswordReset({ email: concurrentEmail.email }), service.requestPasswordReset({ email: concurrentEmail.email })]);
    assert.equal(smtpMessages.length, before + 1, 'la solicitud concurrente debe producir un único envío');
    await prisma.auditoriaSeguridad.deleteMany({ where: { usuarioId: concurrentUserId } });
    await prisma.solicitudRecuperacionContrasena.deleteMany({ where: { usuarioId: concurrentUserId } });
    await prisma.usuario.delete({ where: { id: concurrentUserId } });

    console.log('PR41 password recovery PostgreSQL integration passed: uniform response, hashed single-use token, cooldown, concurrency, session revocation and audit');
  } finally {
    await cleanup();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => { await prisma.$disconnect(); });
