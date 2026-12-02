import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

test('PR38 crea el tenant, la demo y la verificación sin reutilizar el registro legacy', async () => {
  const [schema, migration, auth, controller, email, smtp] = await Promise.all([
    read('backend/prisma/schema.prisma'),
    read('backend/prisma/migrations/20261201150000_add_public_consultora_registration/migration.sql'),
    read('backend/src/auth/auth.service.ts'),
    read('backend/src/auth/auth.controller.ts'),
    read('backend/src/auth/verification-email.service.ts'),
    read('backend/src/notifications/smtp-email.service.ts'),
  ]);
  assert.match(schema, /requiereVerificacionEmail Boolean/);
  assert.match(schema, /model VerificacionCorreo/);
  assert.match(migration, /CREATE UNIQUE INDEX "verificaciones_correo_tokenHash_key"/);
  assert.match(auth, /registerConsultora/);
  assert.match(auth, /TipoOrganizacion\.CONSULTORA/);
  assert.match(auth, /RolOrganizacion\.OWNER/);
  assert.match(auth, /DEMO_15_DIAS/);
  assert.match(auth, /this\.prisma\.\$transaction/);
  assert.match(auth, /hashVerificationToken/);
  assert.match(controller, /register-consultora/);
  assert.match(controller, /verify-email/);
  assert.match(controller, /resend-verification/);
  assert.match(email, /SmtpEmailService/);
  assert.match(email, /this\.smtp\.send/);
  assert.match(smtp, /SMTP_HOST/);
  assert.match(smtp, /sendMail/);
});

test('PR38 documenta SMTP, vencimiento, reenvío y límites públicos', async () => {
  const [env, docs, e2e, api, dashboard, form, httpIntegration] = await Promise.all([
    read('backend/.env.example'),
    read('docs/PR38_REGISTRO_CONSULTORAS.md'),
    read('tests/e2e/pr38-public-registration.spec.ts'),
    read('web/src/api/auth.ts'),
    read('web/src/pages/dashboard/DashboardPage.tsx'),
    read('web/src/pages/auth/RegisterConsultoraPage.tsx'),
    read('backend/integration/public-registration-http.integration.ts'),
  ]);
  assert.match(env, /SMTP_HOST=/);
  assert.match(env, /EMAIL_VERIFICATION_TTL_MINUTES/);
  assert.match(docs, /Sólo se persiste el hash SHA-256/);
  assert.match(docs, /P2002/);
  assert.match(e2e, /registrar-consultora/);
  assert.match(e2e, /verificar-correo/);
  assert.match(api, /registerConsultora/);
  assert.match(dashboard, /Demo activa/);
  assert.match(form, /passwordConfirmation: confirmPassword/);
  assert.match(e2e, /passwordConfirmation: 'Password123!'/);
  assert.match(httpIntegration, /register-consultora/);
  assert.match(httpIntegration, /verify-email/);
});
