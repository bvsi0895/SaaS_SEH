import { expect, test } from '@playwright/test';

test('el contenido se expande al ocultar el menú sin desmontar la pantalla', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('accessToken', 'issue50-layout-token'));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    if (route.request().resourceType() === 'script') return route.continue();
    const json = (body: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/auth/me')) return json({ id: 'issue50-user', email: 'issue50@seh.local', nombre: 'Issue', apellido: '50', rol: 'ADMIN_EMPRESA', activo: true, empresaId: 'issue50-company' });
    if (url.pathname.endsWith('/auth/contextos')) return json([{ organizacionId: 'issue50-org', organizacionEmpresaId: 'issue50-context', empresaId: 'issue50-company', organizacionMiembroId: 'issue50-member', accesoEmpresaId: 'issue50-access', organizacionNombre: 'Consultora', empresaNombre: 'Empresa' }]);
    if (url.pathname.endsWith('/auth/establecimientos')) return json([{ id: 'issue50-est', nombre: 'Planta Issue 50' }]);
    if (url.pathname.endsWith('/usuarios/tecnicos')) return json([{ id: 'issue50-tech', nombre: 'Técnico', apellido: 'Issue 50', rol: 'TECNICO', activo: true }]);
    if (url.pathname.includes('/saas-admin/planes')) return json([]);
    return json({});
  });

  await page.goto('/actividades/nueva');
  const main = page.getByRole('main');
  const menu = page.getByRole('button', { name: /menú lateral/ });
  const openWidth = (await main.boundingBox())?.width || 0;
  await menu.click();
  await expect(main).toBeVisible();
  const closedWidth = (await main.boundingBox())?.width || 0;
  expect(closedWidth).toBeGreaterThan(openWidth);
  await expect(page.getByLabel('Descripción (opcional)')).toBeVisible();
});
