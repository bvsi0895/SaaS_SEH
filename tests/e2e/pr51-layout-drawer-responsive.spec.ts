import { expect, test } from '@playwright/test';

test('al alternar el menú conserva el formulario y ajusta el contenido', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('accessToken', 'pr51-layout-token'));
  await page.route('**/api/**', async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.resourceType() === 'script') return route.continue();
    const json = (body: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    if (url.pathname.endsWith('/auth/me')) return json({ id: 'layout-user', email: 'layout@seh.local', nombre: 'Layout', apellido: 'Test', rol: 'ADMIN_EMPRESA', activo: true, empresaId: 'layout-company' });
    if (url.pathname.endsWith('/auth/contextos')) return json([{ organizacionId: 'layout-org', organizacionEmpresaId: 'layout-context', empresaId: 'layout-company', organizacionMiembroId: 'layout-member', accesoEmpresaId: 'layout-access', organizacionNombre: 'Consultora Layout', empresaNombre: 'Empresa Layout' }]);
    if (url.pathname.endsWith('/auth/establecimientos')) return json([{ id: 'layout-est', empresaId: 'layout-company', nombre: 'Planta Layout', codigo: 'LAY-01' }]);
    if (url.pathname.endsWith('/usuarios/tecnicos')) return json([{ id: 'layout-tech', email: 'tech@seh.local', nombre: 'Técnico', apellido: 'Layout', rol: 'TECNICO', activo: true, empresaId: 'layout-company' }]);
    if (url.pathname.includes('/saas-admin/planes')) return json([]);
    return json({});
  });

  await page.goto('/actividades/nueva');
  const description = page.getByLabel('Descripción (opcional)');
  await description.fill('Borrador que no debe perderse');
  const menu = page.getByRole('button', { name: /menú lateral/ });
  const initialExpanded = await menu.getAttribute('aria-expanded');
  await menu.click();
  await expect(description).toHaveValue('Borrador que no debe perderse');
  await expect(menu).toHaveAttribute('aria-expanded', initialExpanded === 'true' ? 'false' : 'true');
  await menu.click();
  await expect(description).toHaveValue('Borrador que no debe perderse');
});
