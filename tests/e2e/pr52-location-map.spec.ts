import { expect, test } from '@playwright/test';

const user = {
  id: 'map-user', email: 'map@seh.local', nombre: 'Mapa', apellido: 'E2E',
  rol: 'ADMIN_EMPRESA', activo: true, empresaId: 'map-company',
};
const context = [{
  organizacionId: 'map-org', organizacionEmpresaId: 'map-context', empresaId: 'map-company',
  organizacionMiembroId: 'map-member', accesoEmpresaId: 'map-access',
  organizacionNombre: 'Consultora mapa', empresaNombre: 'Empresa mapa',
}];

test('abre el mapa GPS modal desde visitas, inspecciones y hallazgos', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('accessToken', 'map-token'));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const json = (body: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    if (route.request().resourceType() === 'script') return route.continue();
    if (url.pathname.endsWith('/auth/me')) return json(user);
    if (url.pathname.endsWith('/auth/contextos')) return json(context);
    if (url.pathname.endsWith('/auth/establecimientos')) return json([]);
    if (url.pathname.endsWith('/usuarios/tecnicos')) return json([]);
    if (url.pathname.includes('/saas-admin/planes')) return json([]);
    if (url.pathname.endsWith('/usuarios/responsables-resolucion')) return json([]);
    if (url.pathname === '/api/actividades-tecnicas/activity-52') return json({
      id: 'activity-52', tipo: 'RELEVAMIENTO', estado: 'FINALIZADA', fechaProgramada: null,
      inicio: '2026-12-10T13:00:00.000Z', fin: '2026-12-10T14:00:00.000Z', fuenteRegistro: 'MOVIL',
      establecimientoId: 'est-52', tecnicoId: 'tech-52', creadoPorId: 'map-user', inspeccionId: null,
      establecimiento: { id: 'est-52', nombre: 'Planta mapa' }, tecnico: { id: 'tech-52', nombre: 'Técnico', apellido: 'Mapa' },
      ubicaciones: [{ id: 'location-52', momento: 'FIN', latitud: -34.6037, longitud: -58.3816, precisionMetros: 8, origen: 'GPS', estadoVerificacion: 'VERIFICADA', excepcion: null, registradoEn: '2026-12-10T14:00:00.000Z' }],
      evidencias: [],
    });
    if (url.pathname === '/api/inspecciones/inspection-52' || url.pathname === '/api/inspecciones/inspection-gps-54') return json({
      id: url.pathname.split('/').pop(), sector: 'Sector mapa', estado: 'COMPLETADA', fechaHoraInicio: '2026-12-10T13:00:00.000Z',
      fechaProgramada: '2027-01-02T00:00:00.000Z',
      ...(url.pathname.endsWith('inspection-gps-54') ? {
        inicioLatitud: -34.60, inicioLongitud: -58.38, inicioPrecisionMetros: 8,
        inicioUbicacionRegistradaEn: '2026-12-10T13:00:00.000Z', inicioEstadoVerificacion: 'VERIFICADA',
        finLatitud: -34.61, finLongitud: -58.39, finPrecisionMetros: 10,
        finUbicacionRegistradaEn: '2026-12-10T14:00:00.000Z', finEstadoVerificacion: 'FUERA_DE_PERIMETRO',
      } : {}),
      fechaHoraFin: '2026-12-10T14:00:00.000Z', empresaId: 'map-company', usuarioId: 'map-user', creadoPorId: 'map-user',
      asignadoAId: 'map-user', checklistId: 'check-52', establecimientoId: 'est-52', latitud: -34.6037, longitud: -58.3816,
      createdAt: '2026-12-10T12:00:00.000Z', updatedAt: '2026-12-10T14:00:00.000Z',
      checklist: { id: 'check-52', nombre: 'Checklist mapa' }, creadoPor: user, asignadoA: user, usuario: user, items: [], hallazgos: [],
    });
    if (url.pathname === '/api/hallazgos/hallazgo-52') return json({
      id: 'hallazgo-52', titulo: 'Hallazgo mapa', descripcion: 'Hallazgo de prueba', nivelRiesgo: 'MEDIO', estado: 'PENDIENTE',
      ubicacionTexto: 'Sector mapa', latitud: -34.61, longitud: -58.39, fotosUrls: null, inspeccionId: 'inspection-52', createdAt: '2026-12-10T14:00:00.000Z', updatedAt: '2026-12-10T14:00:00.000Z',
      accionesCorrectivas: [], historial: [], inspeccion: {
        id: 'inspection-52', sector: 'Sector mapa', estado: 'COMPLETADA', empresaId: 'map-company', organizacionEmpresaId: 'map-context',
        establecimientoId: 'est-52', latitud: -34.6037, longitud: -58.3816, asignadoA: user, usuario: user, checklist: { id: 'check-52', nombre: 'Checklist mapa' },
      },
    });
    if (url.pathname === '/api/hallazgos' && route.request().method() === 'GET') return json({
      data: [{
        id: 'hallazgo-52', titulo: 'Hallazgo mapa', descripcion: 'Hallazgo de prueba', nivelRiesgo: 'MEDIO', estado: 'PENDIENTE',
        ubicacionTexto: 'Sector mapa', latitud: -34.61, longitud: -58.39, fotosUrls: null, inspeccionId: 'inspection-52',
        createdAt: '2026-12-10T14:00:00.000Z', updatedAt: '2026-12-10T14:00:00.000Z', inspeccion: { sector: 'Sector mapa' },
        accionesCorrectivas: [],
      }], total: 1,
    });
    return json([]);
  });

  const openMap = async (path: string, title: string) => {
    await page.goto(path);
    const mapButton = page.getByRole('button', { name: 'Ver ubicación GPS' });
    await expect(mapButton).toBeVisible();
    await mapButton.click();
    await expect(page.getByRole('dialog')).toContainText(title);
    await expect(page.getByTitle(title)).toBeVisible();
    await page.getByRole('button', { name: 'Cerrar mapa' }).click();
  };

  await openMap('/actividades/activity-52', 'Fin · ubicación registrada');
  await openMap('/inspecciones/inspection-52', 'Ubicación histórica de la inspección');
  await expect(page.getByText('Ubicación histórica', { exact: true })).toBeVisible();
  await expect(page.getByText('Sin verificar', { exact: true })).toBeVisible();
  await expect(page.getByText('02/01/2027', { exact: true })).toBeVisible();

  await page.goto('/inspecciones/inspection-gps-54');
  const maps = page.getByRole('button', { name: 'Ver ubicación GPS' });
  await expect(maps).toHaveCount(2);
  await maps.nth(0).click();
  await expect(page.getByRole('dialog')).toContainText('Ubicación de inicio');
  await page.getByRole('button', { name: 'Cerrar mapa' }).click();
  await maps.nth(1).click();
  await expect(page.getByRole('dialog')).toContainText('Ubicación de finalización');
  await page.getByRole('button', { name: 'Cerrar mapa' }).click();
  await expect(page.getByText('02/01/2027', { exact: true })).toBeVisible();
  await openMap('/hallazgos/hallazgo-52', 'Ubicación GPS del hallazgo');

  await page.goto('/hallazgos');
  const findingRow = page.getByRole('row').filter({ hasText: 'Hallazgo mapa' });
  await expect(findingRow).toBeVisible();
  await expect(findingRow).not.toContainText('-34.61');
  await expect(findingRow.getByRole('button', { name: 'Ver ubicación GPS' })).toBeVisible();
});

test('presenta históricos con GPS embebido sin mostrar ni modificar las coordenadas', async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem('accessToken', 'map-token'));
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const json = (body: unknown) => route.fulfill({ contentType: 'application/json', body: JSON.stringify(body) });
    if (route.request().resourceType() === 'script') return route.continue();
    if (url.pathname.endsWith('/auth/me')) return json(user);
    if (url.pathname.endsWith('/auth/contextos')) return json(context);
    if (url.pathname.endsWith('/auth/establecimientos')) return json([]);
    if (url.pathname.endsWith('/usuarios/tecnicos')) return json([]);
    if (url.pathname.endsWith('/usuarios/responsables-resolucion')) return json([]);
    if (url.pathname === '/api/hallazgos' && route.request().method() === 'GET') return json({
      data: [{
        id: 'historic-finding', titulo: 'Hallazgo histórico', nivelRiesgo: 'BAJO', estado: 'PENDIENTE',
        ubicacionTexto: 'Sector histórico (GPS: -34.61,-58.39)', latitud: null, longitud: null,
        fotosUrls: null, inspeccionId: 'inspection-52', createdAt: '2026-12-10T14:00:00.000Z',
        updatedAt: '2026-12-10T14:00:00.000Z', inspeccion: { sector: 'Sector histórico' }, accionesCorrectivas: [],
      }], total: 1,
    });
    return json([]);
  });

  await page.goto('/hallazgos');
  const row = page.getByRole('row').filter({ hasText: 'Hallazgo histórico' });
  await expect(row).toContainText('Sector histórico');
  await expect(row).not.toContainText('-34.61');
  await expect(row.getByRole('button', { name: 'Ver ubicación GPS' })).toBeVisible();
});
