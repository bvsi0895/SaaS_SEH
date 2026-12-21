import { expect, test, type Page } from '@playwright/test';

const globalUser = {
  id: 'saas-admin-isolation', email: 'jconti@creativewebsite.com.ar', nombre: 'Administrador', apellido: 'SaaS',
  rol: 'ADMIN_SAAS', activo: true, empresaId: null,
};
const operatorUser = {
  id: 'operator-isolation', email: 'operator@seh.local', nombre: 'Operador', apellido: 'SEH',
  rol: 'ADMIN_EMPRESA', rolOrganizacion: 'OWNER', activo: true, empresaId: 'company-operator',
  organizacionId: 'org-operator', organizacionEmpresaId: 'org-company-operator',
};
const operatorContext = {
  organizacionId: 'org-operator', organizacionEmpresaId: 'org-company-operator', empresaId: 'company-operator',
  organizacionMiembroId: 'member-operator', accesoEmpresaId: 'access-operator', rol: 'ADMIN_EMPRESA',
  rolOrganizacion: 'OWNER', organizacionNombre: 'Consultora Operativa', empresaNombre: 'Empresa Operativa',
};

async function mockGlobalSession(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('accessToken', 'global-access-token');
    localStorage.setItem('refreshToken', 'global-refresh-token');
    localStorage.setItem('activeOrganizacionEmpresaId', 'stale-operational-context');
  });
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: globalUser }));
  await page.route('**/api/auth/contextos', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/auth/logout', (route) => route.fulfill({ status: 200, json: {} }));
  await page.route('**/api/saas/admin/planes', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/saas/admin/organizaciones', (route) => route.fulfill({ json: [] }));
}

test('una sesión global redirige todas las rutas operativas sin renderizar MainLayout', async ({ page }) => {
  await mockGlobalSession(page);
  for (const path of ['/', '/dashboard', '/perfil', '/inspecciones']) {
    await page.goto(path);
    await expect(page).toHaveURL(/\/saas-admin$/);
    await expect(page.getByRole('heading', { name: 'Administración SaaS' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Dashboard' })).toHaveCount(0);
    await expect(page.getByText('Consultora Operativa')).toHaveCount(0);
  }
});

test('una sesión global persistente no entra a login y puede cerrar sesión', async ({ page }) => {
  await mockGlobalSession(page);
  await page.goto('/login');
  await expect(page).toHaveURL(/\/saas-admin$/);
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await expect.poll(() => page.evaluate(() => ({
    access: localStorage.getItem('accessToken'), refresh: localStorage.getItem('refreshToken'), context: localStorage.getItem('activeOrganizacionEmpresaId'),
  }))).toEqual({ access: null, refresh: null, context: null });
});

test('un cambio de cuenta conserva el acceso operativo del usuario normal', async ({ page }) => {
  let identity: 'global' | 'operator' = 'global';
  await page.addInitScript(() => {
    localStorage.setItem('accessToken', 'global-access-token');
    localStorage.setItem('refreshToken', 'global-refresh-token');
  });
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: identity === 'global' ? globalUser : operatorUser }));
  await page.route('**/api/auth/contextos', (route) => route.fulfill({ json: identity === 'global' ? [] : [operatorContext] }));
  await page.route('**/api/auth/logout', (route) => route.fulfill({ status: 200, json: {} }));
  await page.route('**/api/auth/login', async (route) => {
    identity = 'operator';
    await route.fulfill({ json: { accessToken: 'operator-access-token', refreshToken: 'operator-refresh-token', usuario: operatorUser } });
  });
  await page.route('**/api/saas/admin/planes', (route) => route.fulfill({ status: identity === 'global' ? 200 : 403, json: identity === 'global' ? [] : { message: 'forbidden' } }));
  await page.route('**/api/saas/admin/organizaciones', (route) => route.fulfill({ status: identity === 'global' ? 200 : 403, json: identity === 'global' ? [] : { message: 'forbidden' } }));

  await page.goto('/saas-admin');
  await expect(page.getByRole('heading', { name: 'Administración SaaS' })).toBeVisible();
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await page.getByLabel('Correo electronico').fill(operatorUser.email);
  await page.getByLabel('Contraseña').fill('not-used-in-mock');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Bienvenido, Operador' })).toBeVisible();
  await page.goto('/saas-admin');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Bienvenido, Operador' })).toBeVisible();
});

test('un refresh que cambia a identidad global revalida y expulsa el layout operativo', async ({ page }) => {
  let identity: 'operator' | 'global' = 'operator';
  let dashboardRequests = 0;
  await page.addInitScript(() => {
    localStorage.setItem('accessToken', 'expired-operator-access-token');
    localStorage.setItem('refreshToken', 'valid-global-refresh-token');
  });
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: identity === 'operator' ? operatorUser : globalUser }));
  await page.route('**/api/auth/contextos', (route) => route.fulfill({ json: identity === 'operator' ? [operatorContext] : [] }));
  await page.route('**/api/auth/refresh', async (route) => {
    identity = 'global';
    await route.fulfill({ json: { accessToken: 'global-access-token', refreshToken: 'global-refresh-token' } });
  });
  await page.route('**/api/dashboard/**', (route) => {
    dashboardRequests += 1;
    if (dashboardRequests === 1) return route.fulfill({ status: 401, json: { message: 'expired' } });
    return route.fulfill({ json: {} });
  });
  await page.route('**/api/saas/admin/planes', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/saas/admin/organizaciones', (route) => route.fulfill({ json: [] }));

  await page.goto('/');
  await expect(page).toHaveURL(/\/saas-admin$/);
  await expect(page.getByRole('heading', { name: 'Administración SaaS' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Dashboard' })).toHaveCount(0);
});
