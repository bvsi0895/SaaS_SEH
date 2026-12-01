import { expect, test, type Page } from '@playwright/test';

const plan = { id: 'plan-pro', codigo: 'PROFESIONAL', nombre: 'Profesional', maxUsuarios: 20, maxEmpresas: 5, activo: true };
const organization = {
  id: 'org-37', nombre: 'Consultora Centro', tipo: 'CONSULTORA', activa: true, miembros: 8, empresas: 2,
  suscripcion: {
    id: 'sub-37', organizacionId: 'org-37', estado: 'ACTIVA', estadoEfectivo: 'ACTIVA', inicio: '2026-01-01T00:00:00.000Z',
    finPeriodo: '2027-01-01T00:00:00.000Z', pruebaFinalizaEn: null, motivo: null, plan,
  },
};

async function prepareSession(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('accessToken', 'e2e-token');
    localStorage.setItem('refreshToken', 'e2e-refresh');
  });
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: { id: 'saas-admin-37', email: 'central@seh.local', nombre: 'Admin', apellido: 'SaaS', rol: 'TECNICO', activo: true, empresaId: 'company-central' } }));
  await page.route('**/api/auth/contextos', (route) => route.fulfill({ json: [] }));
}

test('AdministradorSaaS ve datos reales, detalle y confirma una suspensión con motivo', async ({ page }) => {
  await prepareSession(page);
  let suspensionBody: { motivo?: string } | undefined;
  await page.route('**/api/saas/admin/planes', (route) => route.fulfill({ json: [plan] }));
  await page.route('**/api/saas/admin/organizaciones', (route) => route.fulfill({ json: [organization] }));
  await page.route('**/api/saas/admin/organizaciones/org-37', (route) => route.fulfill({ json: organization.suscripcion }));
  await page.route('**/api/saas/admin/organizaciones/org-37/auditoria', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/saas/admin/organizaciones/org-37/suspender', async (route) => {
    suspensionBody = route.request().postDataJSON();
    await route.fulfill({ json: { ...organization.suscripcion, estado: 'SUSPENDIDA', estadoEfectivo: 'SUSPENDIDA' } });
  });

  await page.goto('/saas-admin');
  await expect(page.getByRole('heading', { name: 'Administración SaaS' })).toBeVisible();
  await expect(page.getByText('Consultora Centro').first()).toBeVisible();
  await expect(page.getByText('8 usuarios · 2 empresas · Profesional')).toBeVisible();
  await page.getByRole('button', { name: 'Ver detalle' }).click();
  await expect(page.getByText('Uso contratado')).toBeVisible();
  await page.getByRole('button', { name: 'Suspender' }).click();
  await page.getByLabel('Motivo').fill('Mora documentada por el área comercial');
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect.poll(() => suspensionBody?.motivo).toBe('Mora documentada por el área comercial');
});

test('un usuario operativo recibe una pantalla de acceso denegado', async ({ page }) => {
  await prepareSession(page);
  await page.route('**/api/saas/admin/planes', (route) => route.fulfill({ status: 403, json: { message: 'Se requiere una autorización de administrador SaaS' } }));
  await page.goto('/saas-admin');
  await expect(page.getByText('Acceso denegado. Se requiere una autorización activa de Administrador SaaS.')).toBeVisible();
  await expect(page.getByText('Consultora Centro')).not.toBeVisible();
});
