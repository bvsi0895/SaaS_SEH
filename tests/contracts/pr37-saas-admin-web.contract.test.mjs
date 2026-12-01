import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { test } from 'node:test';

const root = new URL('../../', import.meta.url);
const read = (path) => readFile(new URL(path, root), 'utf8');

test('PR37 consume el contrato comercial real y conserva la autorización central', async () => {
  const [api, page, controller, guard] = await Promise.all([
    read('web/src/api/saas.ts'),
    read('web/src/pages/saas-admin/SaasAdminPage.tsx'),
    read('backend/src/saas/saas.controller.ts'),
    read('backend/src/saas/saas-admin.guard.ts'),
  ]);
  for (const endpoint of [
    '/saas/admin/planes',
    '/saas/admin/organizaciones',
    '/auditoria',
    '/prueba',
    '/activar',
    '/suspender',
    '/cancelar',
  ]) assert.match(api, new RegExp(endpoint.replaceAll('/', '\\/')));
  assert.match(page, /estadoEfectivo/);
  assert.match(page, /maxUsuarios/);
  assert.match(page, /maxEmpresas/);
  assert.match(page, /motivo/);
  assert.match(controller, /UseGuards\(SaasAdminGuard\)/);
  assert.match(guard, /administradorSaaS/);
  assert.doesNotMatch(page, /OWNER|ADMIN_ORGANIZACION/);
});

test('PR37 registra motivos de prueba y activación sin romper el contrato anterior', async () => {
  const [dto, service, docs] = await Promise.all([
    read('backend/src/saas/dto/saas-subscription.dto.ts'),
    read('backend/src/saas/saas-commercial.service.ts'),
    read('docs/SAAS-CONTROL-PLANE.md'),
  ]);
  assert.match(dto, /class StartTrialDto/);
  assert.match(dto, /class ActivateSubscriptionDto/);
  assert.match(dto, /motivo\?: string/);
  assert.match(service, /this\.prisma\.\$transaction/);
  assert.match(service, /motivo \|\| `\$\{days\} días de prueba`/);
  assert.match(docs, /administradores_saas/);
  assert.match(docs, /gen_random_uuid/);
});

test('PR37 aísla el caché administrativo por usuario y conserva la ruta de alta inicial', async () => {
  const [auth, keys, layout, api, page, e2e] = await Promise.all([
    read('web/src/contexts/AuthContext.tsx'),
    read('web/src/queryKeys.ts'),
    read('web/src/layouts/MainLayout.tsx'),
    read('web/src/api/saas.ts'),
    read('web/src/pages/saas-admin/SaasAdminPage.tsx'),
    read('tests/e2e/pr37-saas-admin.spec.ts'),
  ]);
  assert.match(auth, /queryClient\.clear\(\)/);
  assert.match(auth, /clearSessionCache/);
  assert.match(keys, /saasAdminAccess: \(userId/);
  assert.match(keys, /saasAdminOrganizations: \(userId/);
  assert.match(layout, /queryKeys\.saasAdminAccess\(user\?\.id\)/);
  assert.match(api, /isSaasNotFound/);
  assert.match(page, /Sin suscripción/);
  assert.match(page, /isSaasNotFound\(detail\.error\)/);
  assert.match(e2e, /cambiar de superadministrador a usuario operativo/);
  assert.match(e2e, /permite iniciar una demo para una consultora sin suscripción/);
});

test('PR37 ancla las fechas vencidas del dashboard al reloj real de CI', async () => {
  const integration = await read('backend/integration/dashboard-postgres.integration.ts');
  assert.match(integration, /Date\.UTC\(current\.getUTCFullYear\(\), current\.getUTCMonth\(\), current\.getUTCDate\(\)\)/);
  assert.match(integration, /pastDue fixture must be earlier than the real current time/);
  assert.match(integration, /assert\.equal\(adminKpis\.accionesVencidas, 3\)/);
});
