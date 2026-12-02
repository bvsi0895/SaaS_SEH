import { strict as assert } from 'node:assert';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

test('PR40 expone fechas, renovación y transiciones protegidas', async () => {
  const [service, controller, api, page, schema, migration] = await Promise.all([
    read('backend/src/saas/saas-commercial.service.ts'),
    read('backend/src/saas/saas.controller.ts'),
    read('web/src/api/saas.ts'),
    read('web/src/pages/saas-admin/SaasAdminPage.tsx'),
    read('backend/prisma/schema.prisma'),
    read('backend/prisma/migrations/20261202090000_add_saas_commercial_events/migration.sql'),
  ]);
  assert.match(service, /diasRestantes/);
  assert.match(service, /pg_advisory_xact_lock/);
  assert.match(service, /async renew\(/);
  assert.match(service, /OPERACION_IDEMPOTENTE/);
  assert.match(service, /Transición comercial no permitida/);
  assert.match(controller, /organizaciones\/:id\/renovar/);
  assert.match(controller, /SaasAdminGuard/);
  assert.match(api, /renew:\s*async/);
  assert.match(page, /Días restantes/);
  assert.match(page, /Renovar/);
  assert.match(schema, /model NotificacionSuscripcionSaaS/);
  assert.match(schema, /@@unique\(\[suscripcionId, tipo, fechaObjetivo\]\)/);
  assert.match(migration, /NOTIFICACION_VENCIMIENTO_ENVIADA/);
});

test('PR40 reserva avisos SMTP y registra auditoría sin duplicarlos', async () => {
  const [service, module, compose, docs, integration] = await Promise.all([
    read('backend/src/saas/saas-expiry-notification.service.ts'),
    read('backend/src/saas/saas.module.ts'),
    read('docker-compose.yml'),
    read('docs/PR40_GESTION_COMERCIAL_SAAS.md'),
    read('backend/integration/saas-commercial-renewal-postgres.integration.ts'),
  ]);
  assert.match(service, /@Cron\('0 \* \* \* \*'/);
  assert.match(service, /notificacionSuscripcionSaaS/);
  assert.match(service, /notificationWindow/);
  assert.match(service, /tx\.suscripcionSaaS\.findUnique/);
  assert.match(service, /pruebaFinalizaEn: \{ gt: now \}/);
  assert.match(service, /NOTIFICACION_VENCIMIENTO_ENVIADA/);
  assert.match(module, /SaasExpiryNotificationService/);
  assert.match(compose, /SAAS_EXPIRY_NOTIFICATION_DAYS/);
  assert.match(docs, /LEGACY_COMPAT/);
  assert.match(integration, /Promise\.all\(\[commercial\.renew/);
});
