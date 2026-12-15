import { expect, test } from '@playwright/test';

test('el administrador de la consultora ve estado y vencimiento de su demo', async ({ page }) => {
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
    id: 'subscription-horizonte', organizacionId: 'org-horizonte', estado: 'TRIAL', estadoEfectivo: 'TRIAL',
    inicio: '2026-12-15T00:00:00.000Z', finPeriodo: null, pruebaFinalizaEn: '2026-12-30T00:00:00.000Z', motivo: null,
    plan: { id: 'demo-plan', codigo: 'DEMO_15_DIAS', nombre: 'Demo 15 días', maxUsuarios: 5, maxEmpresas: 1, activo: true },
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
  await expect(page.getByText('Demo activa').first()).toBeVisible();
  await expect(page.getByText('Vencimiento: 30 de diciembre de 2026')).toBeVisible();
  await expect(page.getByText(/Quedan \d+ días de prueba/)).toBeVisible();
});
