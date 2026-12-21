import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(path, 'utf8');

test('los endpoints comerciales aceptan IDs UUID y legacy, pero no relajan otros identificadores', async () => {
  const [controller, pipe, schema, migration] = await Promise.all([
    read('backend/src/saas/saas.controller.ts'),
    read('backend/src/saas/organization-id.pipe.ts'),
    read('backend/prisma/schema.prisma'),
    read('backend/prisma/migrations/20261126120000_add_saas_control_plane/migration.sql'),
  ]);

  assert.match(schema, /model Organizacion \{[\s\S]*?id\s+String\s+@id/);
  assert.match(migration, /preservan toda la historia/i);
  assert.equal((controller.match(/@Param\('id', ParseOrganizationIdPipe\)/g) || []).length, 7);
  assert.match(controller, /organizaciones\/:id\/renovar[\s\S]*?@Param\('id', ParseOrganizationIdPipe\)/);
  assert.match(pipe, /\^\[A-Za-z0-9\]\[A-Za-z0-9_-\]\{0,254\}\$/);
  assert.match(pipe, /BadRequestException/);
  assert.doesNotMatch(controller, /@Param\('id', ParseUUIDPipe\)/);
  assert.match(controller, /@Param\('usuarioId', ParseUUIDPipe\)/);
});
