import { strict as assert } from 'node:assert';
import { ValidationPipe } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { PrismaClient } from '@prisma/client';
import request = require('supertest');
import { AppModule } from '../src/app.module';
import { VerificationEmailService } from '../src/auth/verification-email.service';

process.env.NODE_ENV = process.env.NODE_ENV || 'test';
process.env.JWT_SECRET = process.env.JWT_SECRET || 'pr38-http-test-secret';
process.env.JWT_REFRESH_SECRET = process.env.JWT_REFRESH_SECRET || 'pr38-http-refresh-secret';

const prisma = new PrismaClient();
const sent: Array<{ email: string; token: string }> = [];
const emailSender = {
  sendVerification: async (email: string, _nombre: string, token: string) => { sent.push({ email, token }); },
};

async function cleanup(email: string) {
  const organization = await prisma.organizacion.findFirst({ where: { emailContacto: email }, select: { id: true } });
  if (!organization) return;
  const relations = await prisma.organizacionEmpresa.findMany({ where: { organizacionId: organization.id }, select: { empresaId: true } });
  const members = await prisma.organizacionMiembro.findMany({ where: { organizacionId: organization.id }, select: { usuarioId: true } });
  const userIds = members.map(({ usuarioId }) => usuarioId);
  await prisma.auditoriaSuscripcionSaaS.deleteMany({ where: { organizacionId: organization.id } });
  await prisma.suscripcionSaaS.deleteMany({ where: { organizacionId: organization.id } });
  await prisma.verificacionCorreo.deleteMany({ where: { usuarioId: { in: userIds } } });
  await prisma.accesoEmpresa.deleteMany({ where: { organizacionId: organization.id } });
  await prisma.organizacionMiembro.deleteMany({ where: { organizacionId: organization.id } });
  await prisma.organizacionEmpresa.deleteMany({ where: { organizacionId: organization.id } });
  await prisma.usuario.deleteMany({ where: { id: { in: userIds } } });
  await prisma.organizacion.deleteMany({ where: { id: organization.id } });
  await prisma.empresa.deleteMany({ where: { id: { in: relations.map(({ empresaId }) => empresaId) } } });
}

async function main() {
  const email = `pr38-http-${Date.now()}@seh.test`;
  const password = 'Password123!';
  const payload = {
    nombreConsultora: 'PR38 HTTP Consultora',
    nombre: 'Ana',
    apellido: 'HTTP',
    email,
    password,
    passwordConfirmation: password,
    aceptaTerminos: true,
    aceptaPrivacidad: true,
  };
  const moduleRef = await Test.createTestingModule({ imports: [AppModule] })
    .overrideProvider(VerificationEmailService)
    .useValue(emailSender)
    .compile();
  const app = moduleRef.createNestApplication();
  app.setGlobalPrefix('api');
  app.set('trust proxy', 2);
  app.useGlobalPipes(new ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true }));
  await app.init();

  try {
    const legacyPublic = await request(app.getHttpServer())
      .post('/api/auth/register')
      .send({ nombre: 'Legacy', apellido: 'Publico', email, password, rol: 'ADMIN_EMPRESA' });
    assert.equal(legacyPublic.status, 401, 'el registro legacy no debe aceptar altas públicas');

    const mismatch = await request(app.getHttpServer())
      .post('/api/auth/register-consultora')
      .send({ ...payload, passwordConfirmation: 'Different123!' });
    assert.equal(mismatch.status, 400, 'la API debe rechazar confirmaciones distintas');
    assert.equal(await prisma.organizacion.count({ where: { emailContacto: email } }), 0, 'un rechazo no debe crear un tenant');

    const registration = await request(app.getHttpServer())
      .post('/api/auth/register-consultora')
      .send(payload);
    assert.equal(registration.status, 202);
    assert.equal(sent.length, 1, 'el backend real debe enviar un token de verificación');

    const beforeVerification = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password });
    assert.equal(beforeVerification.status, 401, 'el login debe bloquear cuentas no verificadas');

    const verified = await request(app.getHttpServer())
      .post('/api/auth/verify-email')
      .send({ token: sent[0].token });
    assert.equal(verified.status, 200);

    const loggedIn = await request(app.getHttpServer()).post('/api/auth/login').send({ email, password });
    assert.equal(loggedIn.status, 200);
    assert.ok(loggedIn.body.accessToken);
    assert.ok(loggedIn.body.refreshToken);

    const organization = await prisma.organizacion.findFirstOrThrow({
      where: { emailContacto: email },
      include: { suscripcionSaaS: { include: { plan: true } } },
    });
    assert.equal(organization.suscripcionSaaS?.estado, 'TRIAL');
    assert.equal(organization.suscripcionSaaS?.plan.codigo, 'DEMO_15_DIAS');
    assert.ok(organization.suscripcionSaaS?.pruebaFinalizaEn && organization.suscripcionSaaS.pruebaFinalizaEn.getTime() > Date.now());

    const sameIp = await Promise.all(Array.from({ length: 3 }, () => request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('X-Forwarded-For', '203.0.113.20')
      .send({ refreshToken: 'invalid' })));
    assert.equal(sameIp.filter((response) => response.status === 429).length, 1, 'el límite global debe contar una IP reenviada');
    const otherIp = await request(app.getHttpServer())
      .post('/api/auth/refresh')
      .set('X-Forwarded-For', '203.0.113.21')
      .send({ refreshToken: 'invalid' });
    assert.notEqual(otherIp.status, 429, 'otra IP no debe heredar el cupo de la primera');
    console.log('PR38 HTTP integration passed: DTO mapping, real registration, email verification, demo activation and login');
  } finally {
    await app.close();
    await cleanup(email);
    await prisma.$disconnect();
  }
}

main().catch((error) => { console.error(error); process.exitCode = 1; });
