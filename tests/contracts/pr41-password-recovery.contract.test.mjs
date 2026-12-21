import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

test('PR41 expone recuperación pública segura e idempotente', async () => {
  const [controller, service, dto, schema, migration, module] = await Promise.all([
    read('backend/src/auth/auth.controller.ts'),
    read('backend/src/auth/password-recovery.service.ts'),
    read('backend/src/auth/dto/password-reset.dto.ts'),
    read('backend/prisma/schema.prisma'),
    read('backend/prisma/migrations/20261202110000_add_password_recovery/migration.sql'),
    read('backend/src/auth/auth.module.ts'),
  ]);
  assert.match(controller, /password-reset\/request/);
  assert.match(controller, /password-reset\/confirm/);
  assert.match(controller, /@Throttle\(\{ default: \{ limit: 5/);
  assert.match(service, /randomBytes\(32\)/);
  assert.match(service, /createHash\('sha256'\)/);
  assert.match(service, /tokenVersion: \{ increment: 1 \}/);
  assert.match(service, /refreshToken: null/);
  assert.match(service, /pg_advisory_xact_lock/);
  assert.match(service, /RECUPERACION_TOKEN_INVALIDO/);
  assert.match(service, /void this\.dispatchResetEmail\(request\)/);
  assert.match(service, /solicitudRecuperacionContrasena\.updateMany\(\{\s*where: \{ usuarioId: current\.usuarioId, usadoEn: null \}/);
  assert.match(service, /administradoresSaaS: \{ where: \{ activo: true \}/);
  assert.match(controller, /@Public\(\)[\s\S]*password-reset\/request/);
  assert.match(dto, /passwordConfirmation/);
  assert.match(schema, /model SolicitudRecuperacionContrasena/);
  assert.match(schema, /model AuditoriaSeguridad/);
  assert.match(migration, /solicitudes_recuperacion_contrasena/);
  assert.match(module, /PasswordRecoveryService/);
});

test('PR41 documenta la configuración y el circuito web', async () => {
  const [env, compose, email, requestPage, resetPage, e2e, docs] = await Promise.all([
    read('backend/.env.example'),
    read('docker-compose.yml'),
    read('backend/src/auth/password-reset-email.service.ts'),
    read('web/src/pages/auth/PasswordRecoveryRequestPage.tsx'),
    read('web/src/pages/auth/PasswordRecoveryResetPage.tsx'),
    read('tests/e2e/pr41-password-recovery.spec.ts'),
    read('docs/PR41_RECUPERACION_CONTRASENA.md'),
  ]);
  assert.match(env, /PASSWORD_RESET_TTL_MINUTES=/);
  assert.match(env, /PASSWORD_RESET_RESEND_COOLDOWN_SECONDS=/);
  assert.match(compose, /PASSWORD_RESET_TTL_MINUTES/);
  assert.match(email, /PASSWORD_RESET_TTL_MINUTES/);
  assert.match(requestPage, /recuperar/);
  assert.match(resetPage, /PasswordRecoveryResetPage/);
  assert.match(e2e, /password-reset\/request/);
  assert.match(e2e, /password-reset\/confirm/);
  assert.match(e2e, /sesión activa/);
  assert.match(docs, /tokenVersion/);
  assert.match(docs, /20261202110000/);
});
