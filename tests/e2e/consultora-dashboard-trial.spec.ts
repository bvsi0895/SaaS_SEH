import { expect, test, type Page } from '@playwright/test';

type SubscriptionFixture = {
  estado: 'TRIAL' | 'ACTIVA';
  estadoEfectivo: 'TRIAL' | 'ACTIVA' | 'VENCIDA';
  finPeriodo: string | null;
  pruebaFinalizaEn: string | null;
};

const plan = {
  id: 'demo-plan',
  codigo: 'DEMO_15_DIAS',
  nombre: 'Demo 15 días',
  maxUsuarios: 5,
  maxEmpresas: 1,
  activo: true,
};

async function prepareConsultoraDashboard(page: Page, subscription: SubscriptionFixture) {
  await page.addInitScript(() => {
    localStorage.setItem('accessToken', 'consultora-access-token');
    localStorage.setItem('refreshToken', 'consultora-refresh-token');
  });
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: {
    id: 'consultora-admin', email: 'admin@horizonte.test', nombre: 'Ana', apellido: 'Pérez',
    rol: 'ADMIN_EMPRESA', rolOrganizacion: 'OWNER', organizacionId: 'org-horizonte',
    organizacionEmpresaId: 'org-company-horizonte', empresaId: 'company-horizonte', activo: true,
  } }));
  await page.route('**/api/auth/contextos', (route) => route.fulfill({ json: [{
    organizacionId: 'org-horizonte', organizacionEmpresaId: 'org-company-horizonte', empresaId: 'company-horizonte',
    organizacionMiembroId: 'member-horizonte', accesoEmpresaId: 'access-horizonte', rol: 'ADMIN_EMPRESA',
    rolOrganizacion: 'OWNER', organizacionNombre: 'Consultora Horizonte', empresaNombre: 'Consultora Horizonte',
  }] }));
  await page.route('**/api/saas/cuenta/estado', (route) => route.fulfill({ json: {
    id: 'subscription-horizonte', organizacionId: 'org-horizonte', ...subscription,
    inicio: '2026-12-01T00:00:00.000Z', motivo: null, plan,
  } }));
  await page.route('**/api/auth/establecimientos', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/dashboard/kpis', (route) => route.fulfill({ json: {
    inspeccionesEsteMes: 0, inspeccionesMesAnterior: 0, inspeccionesCompletadasEsteMes: 0, variacionMensual: null,
    hallazgosTotal: 0, hallazgosAbiertos: 0, hallazgosCriticos: 0, hallazgosAltos: 0, hallazgosEnCorreccion: 0,
    hallazgosSolucionados: 0, accionesTotal: 0, accionesPendientes: 0, accionesEnProgreso: 0, accionesResueltas: 0,
    accionesVencidas: 0, tasaCumplimiento: null,
  } }));
  await page.route('**/api/dashboard/tendencias', (route) => route.fulfill({ json: { inspecciones: {}, hallazgos: {} } }));
  await page.route('**/api/dashboard/top-sectores', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/dashboard/actividad-reciente', (route) => route.fulfill({ json: { inspecciones: [], hallazgos: [], acciones: [] } }));
  await page.goto('/');
  await expect(page.getByText('Estado de la cuenta comercial')).toBeVisible();
}

test('muestra el vencimiento real de una TRIAL vigente', async ({ page }) => {
  await prepareConsultoraDashboard(page, {
    estado: 'TRIAL', estadoEfectivo: 'TRIAL', finPeriodo: null,
    pruebaFinalizaEn: '2026-12-30T00:00:00.000Z',
  });

  await expect(page.getByText('Demo activa').first()).toBeVisible();
  await expect(page.getByText('Vencimiento: 30 de diciembre de 2026')).toBeVisible();
  await expect(page.getByText(/^Quedan \d+ días de prueba\.$/)).toBeVisible();
});

test('conserva el vencimiento real de una TRIAL vencida', async ({ page }) => {
  await prepareConsultoraDashboard(page, {
    estado: 'TRIAL', estadoEfectivo: 'VENCIDA', finPeriodo: null,
    pruebaFinalizaEn: '2026-12-10T00:00:00.000Z',
  });

  await expect(page.getByText('Suscripción vencida')).toBeVisible();
  await expect(page.getByText('Vencimiento: 10 de diciembre de 2026')).toBeVisible();
  await expect(page.getByText('Vencimiento: Sin fecha de vencimiento')).toHaveCount(0);
});

test('muestra el vencimiento de una suscripción ACTIVA', async ({ page }) => {
  await prepareConsultoraDashboard(page, {
    estado: 'ACTIVA', estadoEfectivo: 'ACTIVA', finPeriodo: '2027-01-15T00:00:00.000Z',
    pruebaFinalizaEn: null,
  });

  await expect(page.getByText('Suscripción activa')).toBeVisible();
  await expect(page.getByText('Vencimiento: 15 de enero de 2027')).toBeVisible();
});

test('indica cuando la suscripción no tiene fecha de vencimiento', async ({ page }) => {
  await prepareConsultoraDashboard(page, {
    estado: 'ACTIVA', estadoEfectivo: 'ACTIVA', finPeriodo: null,
    pruebaFinalizaEn: null,
  });

  await expect(page.getByText('Vencimiento: Sin fecha de vencimiento')).toBeVisible();
});
