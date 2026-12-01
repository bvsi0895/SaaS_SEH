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
