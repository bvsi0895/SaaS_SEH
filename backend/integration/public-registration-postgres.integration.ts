import { strict as assert } from 'node:assert';
import { UnauthorizedException } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { createHash, randomUUID } from 'node:crypto';
import { AuthService } from '../src/auth/auth.service';
import { TenancyService } from '../src/tenancy/tenancy.service';

const prisma = new PrismaClient();
const sent: Array<{ email: string; token: string }> = [];
let emailShouldFail = false;
const emailSender = { sendVerification: async (email: string, _nombre: string, token: string) => { if (emailShouldFail) throw new Error('SMTP temporalmente no disponible'); sent.push({ email, token }); } };
const config = { get: (key: string) => ({ JWT_SECRET: 'pr38-secret', JWT_REFRESH_SECRET: 'pr38-refresh', JWT_EXPIRATION: '1h', EMAIL_VERIFICATION_TTL_MINUTES: '60', EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS: '10' } as Record<string, string | undefined>)[key] };
const jwt = { signAsync: async (_payload: unknown, options: { expiresIn: string }) => options.expiresIn === '30d' ? 'refresh-token' : 'access-token', verifyAsync: async () => ({}) };
const tenancy = new TenancyService(prisma);
const auth = new AuthService(prisma as never, jwt as never, config as never, tenancy, undefined, emailSender as never);

const registration = (email: string, nombreConsultora: string) => ({
  nombreConsultora,
  nombre: 'Ana',
  apellido: 'PR38',
  email,
  password: 'Password123!',
  passwordConfirmation: 'Password123!',
  aceptaTerminos: true,
  aceptaPrivacidad: true,
});

async function cleanup() {
  const organizations = await prisma.organizacion.findMany({ where: { nombre: { startsWith: 'PR38 ' } }, select: { id: true } });
  const organizationIds = organizations.map(({ id }) => id);
  if (!organizationIds.length) return;
  const relations = await prisma.organizacionEmpresa.findMany({ where: { organizacionId: { in: organizationIds } }, select: { id: true, empresaId: true } });
  const users = await prisma.organizacionMiembro.findMany({ where: { organizacionId: { in: organizationIds } }, select: { usuarioId: true } });
  await prisma.auditoriaSuscripcionSaaS.deleteMany({ where: { organizacionId: { in: organizationIds } } });
  await prisma.suscripcionSaaS.deleteMany({ where: { organizacionId: { in: organizationIds } } });
  await prisma.accesoEmpresa.deleteMany({ where: { organizacionId: { in: organizationIds } } });
  await prisma.organizacionMiembro.deleteMany({ where: { organizacionId: { in: organizationIds } } });
  await prisma.organizacionEmpresa.deleteMany({ where: { organizacionId: { in: organizationIds } } });
  await prisma.usuario.deleteMany({ where: { id: { in: users.map(({ usuarioId }) => usuarioId) } } });
  await prisma.organizacion.deleteMany({ where: { id: { in: organizationIds } } });
  await prisma.empresa.deleteMany({ where: { id: { in: relations.map(({ empresaId }) => empresaId) } } });
}

async function main() {
  await cleanup();
  sent.length = 0;
  const email = `pr38-${randomUUID()}@seh.test`;
  const first = registration(email, `PR38 Consultora ${randomUUID()}`);
  await auth.registerConsultora(first);
  assert.equal(sent.length, 1);

  const organization = await prisma.organizacion.findFirst({ where: { emailContacto: email }, include: { suscripcionSaaS: { include: { plan: true } }, miembros: true } });
  assert.ok(organization);
  assert.equal(organization.suscripcionSaaS?.plan.codigo, 'DEMO_15_DIAS');
  assert.equal(organization.suscripcionSaaS?.estado, 'TRIAL');
  assert.equal(organization.suscripcionSaaS?.pruebaFinalizaEn, null, 'la demo todavía no corre antes de verificar');
  const unverified = await prisma.usuario.findUniqueOrThrow({ where: { email } });
  assert.equal(unverified.activo, false);
  await assert.rejects(auth.login({ email, password: first.password }), (error: unknown) => error instanceof UnauthorizedException);

  await auth.verifyEmail(sent[0].token);
  const verified = await prisma.usuario.findUniqueOrThrow({ where: { email } });
  assert.equal(verified.activo, true);
  const started = await prisma.suscripcionSaaS.findUniqueOrThrow({ where: { organizacionId: organization.id } });
  assert.ok(started.inicio.getTime() >= verified.emailVerificadoEn!.getTime() - 1000);
  assert.ok(started.pruebaFinalizaEn && started.pruebaFinalizaEn.getTime() > Date.now() + 14 * 24 * 60 * 60 * 1000);
  await assert.doesNotReject(auth.login({ email, password: first.password }));

  const failedEmail = `pr38-failed-${randomUUID()}@seh.test`;
  emailShouldFail = true;
  await auth.registerConsultora(registration(failedEmail, `PR38 Consultora ${randomUUID()}`));
  emailShouldFail = false;
  assert.equal(await prisma.organizacion.count({ where: { emailContacto: failedEmail } }), 1, 'un fallo SMTP no debe crear duplicados');
  const failedUser = await prisma.usuario.findUniqueOrThrow({ where: { email: failedEmail } });
  assert.ok(await prisma.verificacionCorreo.findFirst({ where: { usuarioId: failedUser.id, usadoEn: { not: null } } }));
  await auth.resendEmailVerification({ email: failedEmail });
  assert.equal(sent.length, 2, 'el reenvío debe recuperar un registro persistido tras fallar SMTP');
  await auth.verifyEmail(sent[1].token);

  await auth.registerConsultora(first);
  assert.equal((await prisma.organizacion.count({ where: { emailContacto: email } })), 1, 'un email duplicado no debe crear otro tenant');

  const secondEmail = `pr38-${randomUUID()}@seh.test`;
  const second = registration(secondEmail, `PR38 Consultora ${randomUUID()}`);
  await auth.registerConsultora(second);
  const secondOrganization = await prisma.organizacion.findFirstOrThrow({ where: { emailContacto: secondEmail } });
  assert.notEqual(secondOrganization.id, organization.id, 'dos registros deben quedar aislados');

  const expiringEmail = `pr38-${randomUUID()}@seh.test`;
  await auth.registerConsultora(registration(expiringEmail, `PR38 Consultora ${randomUUID()}`));
  const expiringToken = sent.at(-1)!.token;
  await prisma.verificacionCorreo.update({ where: { tokenHash: createHash('sha256').update(expiringToken).digest('hex') }, data: { expiraEn: new Date(Date.now() - 1000) } });
  await assert.rejects(auth.verifyEmail(expiringToken));

  const concurrentEmail = `pr38-${randomUUID()}@seh.test`;
  const concurrent = await Promise.all([
    auth.registerConsultora(registration(concurrentEmail, `PR38 Consultora ${randomUUID()}`)),
    auth.registerConsultora(registration(concurrentEmail, `PR38 Consultora ${randomUUID()}`)),
  ]);
  assert.equal(concurrent.length, 2);
  assert.equal(await prisma.organizacion.count({ where: { emailContacto: concurrentEmail } }), 1, 'registro concurrente no debe crear tenants parciales');

  await cleanup();
  emailShouldFail = false;
  console.log('PR38 public registration PostgreSQL integration passed: transactional tenant, 15-day trial, verification, duplicates, expiration, isolation and concurrency');
}

main().catch((error) => { console.error(error); process.exitCode = 1; }).finally(async () => { await prisma.$disconnect(); });
