import { expect, test } from '@playwright/test';

const operatorUser = {
  id: 'operator-revalidation', email: 'operator@seh.local', nombre: 'Operador', apellido: 'SEH',
  rol: 'TECNICO', activo: true, empresaId: 'company-revalidation',
};

const context = {
  organizacionId: 'org-revalidation', organizacionEmpresaId: 'org-company-revalidation',
  empresaId: 'company-revalidation', organizacionMiembroId: 'member-revalidation',
  accesoEmpresaId: 'access-revalidation', rol: 'TECNICO', rolOrganizacion: 'OWNER',
  organizacionNombre: 'Consultora Revalidation', empresaNombre: 'Empresa Revalidation',
};

test('un refresh automático conserva una inspección parcialmente completada', async ({ page }) => {
  let refreshRequests = 0;
  let createRequests = 0;

  await page.addInitScript(() => {
    localStorage.setItem('accessToken', 'operator-access-token');
    localStorage.setItem('refreshToken', 'operator-refresh-token');
  });
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: operatorUser }));
  await page.route('**/api/auth/contextos', (route) => route.fulfill({ json: [context] }));
  await page.route('**/api/auth/refresh', async (route) => {
    refreshRequests += 1;
    await route.fulfill({ json: { accessToken: 'operator-access-token-refreshed', refreshToken: 'operator-refresh-token-refreshed' } });
  });
  await page.route('**/api/auth/establecimientos', (route) => route.fulfill({ json: [{ id: 'establishment-revalidation', nombre: 'Planta principal' }] }));
  await page.route(/\/api\/checklists(?:\?|$)/, (route) => route.fulfill({ json: [{
    id: '11111111-1111-4111-8111-111111111111', nombre: 'Checklist de prueba', tipo: 'GENERAL', activo: true,
  }] }));
  await page.route('**/api/saas/admin/planes', (route) => route.fulfill({ status: 403, json: { message: 'forbidden' } }));
  await page.route(/\/api\/inspecciones$/, (route) => {
    createRequests += 1;
    if (createRequests === 1) {
      return route.fulfill({ status: 401, json: { message: 'access token expired' } });
    }
    return route.fulfill({ status: 422, json: { message: 'simulated validation error' } });
  });

  await page.goto('/inspecciones/nueva');
  await page.getByLabel('Establecimiento').click();
  await page.getByRole('option', { name: 'Planta principal' }).click();
  await page.getByLabel('Checklist').click();
  await page.getByRole('option', { name: /Checklist de prueba/ }).click();
  await page.getByLabel('Sector / área').fill('Sector de producción');
  await page.getByLabel('Descripción (opcional)').fill('Inspección parcialmente completada');

  await page.getByRole('button', { name: 'Iniciar inspección' }).click();
  await expect.poll(() => refreshRequests).toBe(1);
  await expect(page.getByText('simulated validation error')).toBeVisible();
  await expect(page.getByText('Planta principal', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Checklist de prueba (GENERAL)', { exact: true }).first()).toBeVisible();
  await expect(page.getByLabel('Sector / área')).toHaveValue('Sector de producción');
  await expect(page.getByLabel('Descripción (opcional)')).toHaveValue('Inspección parcialmente completada');
});
