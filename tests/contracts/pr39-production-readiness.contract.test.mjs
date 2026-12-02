import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

test('PR39 pasa configuración segura al backend y corrige el TTL global', async () => {
  const [compose, env, app, main, validation] = await Promise.all([
    read('docker-compose.yml'), read('.env.example'), read('backend/src/app.module.ts'), read('backend/src/main.ts'), read('backend/src/config/env.validation.ts'),
  ]);
  for (const key of ['PUBLIC_WEB_URL', 'EMAIL_VERIFICATION_TTL_MINUTES', 'EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS', 'SMTP_HOST', 'SMTP_FROM', 'TRUST_PROXY_HOPS']) assert.match(compose, new RegExp(`${key}:`));
  assert.match(env, /SMTP_PASSWORD=/);
  assert.match(app, /RATE_LIMIT_TTL.*\* 1000/);
  assert.match(main, /trust proxy/);
  assert.match(validation, /Configuración de producción incompleta/);
});

test('PR39 protege el registro legacy y arranca la demo al verificar', async () => {
  const [controller, auth, schema, migration, docs, app, registerPage] = await Promise.all([
    read('backend/src/auth/auth.controller.ts'), read('backend/src/auth/auth.service.ts'), read('backend/prisma/schema.prisma'),
    read('backend/prisma/migrations/20261201170000_production_registration_hardening/migration.sql'), read('docs/PR39_PREPARACION_PRODUCCION.md'), read('web/src/App.tsx'), read('web/src/pages/auth/RegisterConsultoraPage.tsx'),
  ]);
  assert.match(controller, /@UseGuards\(JwtAuthGuard, RolesGuard\)\s+@Post\('register'\)/);
  assert.match(auth, /TRIAL_INICIADA/);
  assert.match(auth, /pruebaFinalizaEn: null/);
  assert.match(auth, /startTrialAfterVerification/);
  assert.match(schema, /terminosVersion String\?/);
  assert.match(migration, /ADD VALUE IF NOT EXISTS 'TRIAL_INICIADA'/);
  assert.match(docs, /backup/);
  assert.match(docs, /rollback/i);
  assert.match(app, /path="\/terminos"/);
  assert.match(app, /path="\/privacidad"/);
  assert.match(registerPage, /to="\/terminos"[^>]+target="_blank"[^>]+rel="noopener noreferrer"/);
  assert.match(registerPage, /to="\/privacidad"[^>]+target="_blank"[^>]+rel="noopener noreferrer"/);
});
