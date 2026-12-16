import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(path, 'utf8');

test('el Administrador SaaS global no requiere ni recibe un tenant operativo', async () => {
  const [schema, migration, jwt, guard, authGuard] = await Promise.all([
    read('backend/prisma/schema.prisma'),
    read('backend/prisma/migrations/20261216090000_add_global_saas_admin_identity/migration.sql'),
    read('backend/src/auth/strategies/jwt.strategy.ts'),
    read('backend/src/saas/saas-admin.guard.ts'),
    read('backend/src/auth/guards/jwt-auth.guard.ts'),
  ]);

  assert.match(schema, /ADMIN_SAAS/);
  assert.match(schema, /empresaId String\?/);
  assert.match(migration, /ALTER TYPE "Rol" ADD VALUE 'ADMIN_SAAS'/);
  assert.match(migration, /ALTER COLUMN "empresaId" DROP NOT NULL/);
  assert.match(jwt, /empresaId === null/);
  assert.match(guard, /empresaId: null, rol: Rol\.ADMIN_SAAS/);
  assert.match(authGuard, /no tiene acceso operativo multi-tenant/);
});

test('el aprovisionamiento es CLI server-only, exige contraseña externa y usa bcrypt', async () => {
  const [cli, authController, docs] = await Promise.all([
    read('backend/prisma/provision-saas-admin.ts'),
    read('backend/src/auth/auth.controller.ts'),
    read('docs/SAAS_ADMIN_BOOTSTRAP.md'),
  ]);

  assert.match(cli, /SAAS_ADMIN_PROVISIONING !== 'true'/);
  assert.match(cli, /SAAS_ADMIN_PASSWORD/);
  assert.match(cli, /bcrypt\.hash\(password, 12\)/);
  assert.match(cli, /empresaId: null/);
  assert.doesNotMatch(authController, /provision|bootstrap|createSaasAdmin/i);
  assert.match(docs, /read -r -s SAAS_ADMIN_PASSWORD/);
  assert.doesNotMatch(docs, /SAAS_ADMIN_PASSWORD\s*=\s*['"`]/);
});

test('la revocación invalida autorización y sesión', async () => {
  const service = await read('backend/src/saas/saas-commercial.service.ts');
  const controller = await read('backend/src/saas/saas.controller.ts');

  assert.match(controller, /administradores\/:usuarioId\/revocacion/);
  assert.match(service, /administradorSaaS\.update/);
  assert.match(service, /activo: false/);
  assert.match(service, /tokenVersion: \{ increment: 1 \}/);
  assert.match(service, /refreshToken: null/);
  assert.match(service, /pg_advisory_xact_lock/);
  assert.match(service, /administradorSaaS\.count/);
  assert.match(service, /último Administrador SaaS activo/);
});
