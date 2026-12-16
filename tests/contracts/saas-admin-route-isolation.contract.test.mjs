import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(path, 'utf8');

test('las rutas web separan la identidad global del layout operativo', async () => {
  const [app, authContext, client, saasPage, e2e] = await Promise.all([
    read('web/src/App.tsx'),
    read('web/src/contexts/AuthContext.tsx'),
    read('web/src/api/client.ts'),
    read('web/src/pages/saas-admin/SaasAdminPage.tsx'),
    read('tests/e2e/saas-admin-route-isolation.spec.ts'),
  ]);

  assert.match(app, /isGlobalSaas/);
  assert.match(app, /isGlobalSaas && !allowGlobalSaas/);
  assert.match(app, /!isGlobalSaas && allowGlobalSaas/);
  assert.match(app, /user\?\.rol === 'ADMIN_SAAS' \? '\/saas-admin' : '\/'/);
  assert.match(authContext, /setUser\(null\)/);
  assert.match(authContext, /userToSync\?\.rol === 'ADMIN_SAAS' \? \[\] : await authApi\.getContexts/);
  assert.match(authContext, /AUTH_SESSION_CHANGED_EVENT/);
  assert.match(authContext, /type SessionValidationMode = 'initial' \| 'silent'/);
  assert.match(authContext, /checkAuth\('silent'\)/);
  assert.match(authContext, /if \(isInitialValidation\) setIsLoading\(true\)/);
  assert.match(authContext, /sessionSnapshot\.current !== sessionFingerprint\(nextSession\)/);
  assert.match(client, /AUTH_SESSION_CHANGED_EVENT/);
  assert.match(client, /dispatchEvent\(new Event\(AUTH_SESSION_CHANGED_EVENT\)\)/);
  assert.match(saasPage, /const \{ user, logout \} = useAuth\(\)/);
  assert.match(saasPage, /navigate\('\/login', \{ replace: true \}\)/);
  assert.match(e2e, new RegExp('/dashboard'));
  assert.match(e2e, /refresh que cambia a identidad global/);
});

test('el guard backend clasifica y rechaza globales antes de resolver tenant', async () => {
  const [guard, spec] = await Promise.all([
    read('backend/src/auth/guards/jwt-auth.guard.ts'),
    read('backend/src/auth/guards/jwt-auth.guard.spec.ts'),
  ]);

  assert.match(guard, /rol === 'ADMIN_SAAS' && user\.empresaId === null/);
  assert.match(guard, /El Administrador SaaS no tiene acceso operativo multi-tenant/);
  assert.match(spec, /rejects a global SaaS identity before resolving any tenant/);
  assert.match(spec, /resolveForUser\)\.not\.toHaveBeenCalled/);
});
