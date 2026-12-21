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
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: { id: 'saas-admin-37', email: 'central@seh.local', nombre: 'Admin', apellido: 'SaaS', rol: 'ADMIN_SAAS', activo: true, empresaId: null } }));
  await page.route('**/api/auth/contextos', (route) => route.fulfill({ json: [] }));
}

async function prepareOperatorSession(page: Page) {
  await page.addInitScript(() => {
    localStorage.setItem('accessToken', 'e2e-token');
    localStorage.setItem('refreshToken', 'e2e-refresh');
  });
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: { id: 'operator-37', email: 'operador@seh.local', nombre: 'Operador', apellido: 'E2E', rol: 'TECNICO', activo: true, empresaId: 'company-a' } }));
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
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBeTruthy();
  await expect(page.getByRole('heading', { name: 'Administración SaaS' })).toBeVisible();
  await expect(page.getByText('Consultora Centro').first()).toBeVisible();
  await expect(page.getByText('8 usuarios · 2 empresas · Profesional')).toBeVisible();
  await page.getByRole('button', { name: 'Ver detalle' }).click();
  await expect(page.getByText('Uso contratado')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Iniciar demo' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cambiar plan' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Renovar' })).toBeVisible();
  await page.getByRole('button', { name: 'Suspender' }).click();
  await page.getByLabel('Motivo').fill('Mora documentada por el área comercial');
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect.poll(() => suspensionBody?.motivo).toBe('Mora documentada por el área comercial');
});

test('presenta inicio y auditoría correctamente al cruzar medianoche argentina', async ({ page }) => {
  await prepareSession(page);
  const nearMidnight = {
    ...organization,
    suscripcion: {
      ...organization.suscripcion,
      inicio: '2027-01-31T02:59:00.000Z',
    },
  };
  await page.route('**/api/saas/admin/planes', (route) => route.fulfill({ json: [plan] }));
  await page.route('**/api/saas/admin/organizaciones', (route) => route.fulfill({ json: [nearMidnight] }));
  await page.route('**/api/saas/admin/organizaciones/org-37', (route) => route.fulfill({ json: nearMidnight.suscripcion }));
  await page.route('**/api/saas/admin/organizaciones/org-37/auditoria', (route) => route.fulfill({ json: [
    { id: 'audit-before-midnight', evento: 'ACTIVADA', creadoEn: '2027-01-31T02:59:00.000Z', motivo: 'Antes de medianoche' },
    { id: 'audit-after-midnight', evento: 'RENOVADA', creadoEn: '2027-01-31T03:00:00.000Z', motivo: 'Después de medianoche' },
  ] }));

  await page.goto('/saas-admin');
  await page.getByRole('button', { name: 'Ver detalle' }).click();
  await expect(page.getByText('30/1/27, 11:59 p. m.')).toBeVisible();
  await page.getByRole('tab', { name: 'Historial comercial' }).click();
  await expect(page.getByText('30/1/27, 11:59 p. m.')).toBeVisible();
  await expect(page.getByText('31/1/27, 12:00 a. m.')).toBeVisible();
});

test('un usuario operativo recibe una pantalla de acceso denegado', async ({ page }) => {
  await prepareOperatorSession(page);
  await page.goto('/saas-admin');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Administración SaaS' })).toHaveCount(0);
  await expect(page.getByText('Consultora Centro')).not.toBeVisible();
});

test('permite iniciar una demo para una consultora sin suscripción', async ({ page }) => {
  await prepareSession(page);
  let subscriptionCreated = false;
  await page.route('**/api/saas/admin/planes', (route) => route.fulfill({ json: [plan] }));
  await page.route('**/api/saas/admin/organizaciones', (route) => route.fulfill({ json: [{ ...organization, suscripcion: subscriptionCreated ? { ...organization.suscripcion, estado: 'TRIAL', estadoEfectivo: 'TRIAL', pruebaFinalizaEn: '2027-01-16T00:00:00.000Z', finPeriodo: null } : null }] }));
  await page.route('**/api/saas/admin/organizaciones/org-37', (route) => subscriptionCreated
    ? route.fulfill({ json: { ...organization.suscripcion, estado: 'TRIAL', estadoEfectivo: 'TRIAL', pruebaFinalizaEn: '2027-01-16T00:00:00.000Z', finPeriodo: null } })
    : route.fulfill({ status: 404, json: { message: 'La organización no tiene una suscripción comercial' } }));
  await page.route('**/api/saas/admin/organizaciones/org-37/prueba', async (route) => {
    subscriptionCreated = true;
    await route.fulfill({ json: { ...organization.suscripcion, estado: 'TRIAL', estadoEfectivo: 'TRIAL', pruebaFinalizaEn: '2027-01-16T00:00:00.000Z', finPeriodo: null } });
  });

  await page.goto('/saas-admin');
  await page.getByRole('button', { name: 'Ver detalle' }).click();
  await expect(page.getByText('Sin suscripción. Podés iniciar el período de demo para esta consultora.')).toBeVisible();
  await page.getByRole('button', { name: 'Iniciar demo' }).click();
  await page.getByLabel('Motivo').fill('Demo inicial aprobada');
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect(page.getByText('En demo').first()).toBeVisible();
});

test('limpia el caché al cambiar de superadministrador a usuario operativo en la misma sesión', async ({ page }) => {
  let currentSession: 'admin' | 'operator' = 'admin';
  await page.addInitScript(() => {
    localStorage.setItem('accessToken', 'admin-token');
    localStorage.setItem('refreshToken', 'admin-refresh');
  });
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: currentSession === 'operator'
    ? { id: 'operator-37', email: 'operador@seh.local', nombre: 'Operador', apellido: 'E2E', rol: 'TECNICO', activo: true, empresaId: 'company-a' }
    : { id: 'saas-admin-37', email: 'central@seh.local', nombre: 'Admin', apellido: 'SaaS', rol: 'ADMIN_SAAS', activo: true, empresaId: null } }));
  await page.route('**/api/auth/contextos', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/auth/logout', (route) => route.fulfill({ status: 200, json: {} }));
  await page.route('**/api/auth/login', async (route) => {
    currentSession = 'operator';
    await route.fulfill({ json: { accessToken: 'operator-token', refreshToken: 'operator-refresh', usuario: { id: 'operator-37', email: 'operador@seh.local', nombre: 'Operador', apellido: 'E2E', rol: 'TECNICO', activo: true, empresaId: 'company-a' } } });
  });
  await page.route('**/api/saas/admin/planes', (route) => currentSession === 'operator'
    ? route.fulfill({ status: 403, json: { message: 'Se requiere una autorización de administrador SaaS' } })
    : route.fulfill({ json: [plan] }));
  await page.route('**/api/saas/admin/organizaciones', (route) => route.fulfill({ json: [organization] }));
  await page.route('**/api/saas/admin/organizaciones/org-37', (route) => route.fulfill({ json: organization.suscripcion }));

  await page.goto('/saas-admin');
  await expect(page.getByText('Consultora Centro').first()).toBeVisible();
  await page.goto('/');
  await page.getByRole('button', { name: 'Cerrar sesión' }).click();
  await expect(page).toHaveURL(/\/login$/);
  await page.getByLabel('Correo electronico').fill('operador@seh.local');
  await page.getByLabel('Contraseña').fill('not-used-in-mock');
  await page.getByRole('button', { name: 'Ingresar' }).click();
  await page.goto('/saas-admin');
  await expect(page).toHaveURL(/\/$/);
  await expect(page.getByRole('heading', { name: 'Administración SaaS' })).toHaveCount(0);
  await expect(page.getByText('Consultora Centro')).not.toBeVisible();
});

test('muestra días restantes y envía una renovación con motivo', async ({ page }) => {
  await prepareSession(page);
  let renewalBody: Record<string, unknown> | undefined;
  const renewable = { ...organization.suscripcion, diasRestantes: 30 };
  await page.route('**/api/saas/admin/planes', (route) => route.fulfill({ json: [plan] }));
  await page.route('**/api/saas/admin/organizaciones', (route) => route.fulfill({ json: [{ ...organization, suscripcion: renewable }] }));
  await page.route('**/api/saas/admin/organizaciones/org-37', (route) => route.fulfill({ json: renewable }));
  await page.route('**/api/saas/admin/organizaciones/org-37/renovar', async (route) => {
    renewalBody = route.request().postDataJSON();
    await route.fulfill({ json: { ...renewable, finPeriodo: '2027-02-01T00:00:00.000Z', diasRestantes: 60 } });
  });

  await page.goto('/saas-admin');
  await page.getByRole('button', { name: 'Ver detalle' }).click();
  await expect(page.getByText('Días restantes')).toBeVisible();
  await expect(page.getByText('30')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Iniciar demo' })).toHaveCount(0);
  await page.getByRole('button', { name: 'Renovar' }).click();
  await expect(page.getByRole('heading', { name: 'Renovar suscripción' })).toBeVisible();
  await expect(page.getByTestId('commercial-plan-select')).toHaveClass(/Mui-disabled/);
  await expect(page.getByText('Vencimiento vigente: 1 ene 2027')).toBeVisible();
  await page.getByLabel('Nuevo vencimiento').fill('2027-02-01');
  await page.getByLabel('Motivo').fill('Renovación anual aprobada');
  await page.getByRole('button', { name: 'Confirmar' }).click();
  await expect.poll(() => renewalBody).toMatchObject({ finPeriodo: '2027-02-01', motivo: 'Renovación anual aprobada' });
});

test('expone sólo las operaciones válidas para una suscripción suspendida', async ({ page }) => {
  await prepareSession(page);
  const suspended = { ...organization, suscripcion: { ...organization.suscripcion, estado: 'SUSPENDIDA', estadoEfectivo: 'SUSPENDIDA' } };
  await page.route('**/api/saas/admin/planes', (route) => route.fulfill({ json: [plan] }));
  await page.route('**/api/saas/admin/organizaciones', (route) => route.fulfill({ json: [suspended] }));
  await page.route('**/api/saas/admin/organizaciones/org-37', (route) => route.fulfill({ json: suspended.suscripcion }));

  await page.goto('/saas-admin');
  await page.getByRole('button', { name: 'Ver detalle' }).click();
  await expect(page.getByRole('button', { name: 'Reactivar suscripción' })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Suspender' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Renovar' })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Cancelar' })).toBeVisible();
});
