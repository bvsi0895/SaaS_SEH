import { expect, test } from '@playwright/test';

const user = {
  id: 'photo-user', email: 'photo@seh.local', nombre: 'Foto', apellido: 'E2E',
  rol: 'ADMIN_EMPRESA', activo: true, empresaId: 'photo-company',
};
const context = [{
  organizacionId: 'photo-org', organizacionEmpresaId: 'photo-context', empresaId: 'photo-company',
  organizacionMiembroId: 'photo-member', accesoEmpresaId: 'photo-access',
  organizacionNombre: 'Consultora fotos', empresaNombre: 'Empresa fotos',
}];
const onePixelPng = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII=', 'base64');

test('recupera y visualiza fotografías de actividad sólo con el contexto autorizado', async ({ page }) => {
  await page.addInitScript(() => {
    localStorage.setItem('accessToken', 'photo-token');
    localStorage.setItem('activeOrganizacionEmpresaId', 'photo-context');
  });
  await page.route('**/api/**', async (route) => {
    const url = new URL(route.request().url());
    const json = (body: unknown, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    if (route.request().resourceType() === 'script') return route.continue();
    if (url.pathname.endsWith('/auth/me')) return json(user);
    if (url.pathname.endsWith('/auth/contextos')) return json(context);
    if (url.pathname === '/api/actividades-tecnicas/activity-photo-48') {
      if (route.request().headers()['x-organizacion-empresa-id'] !== 'photo-context') return json({ message: 'Actividad técnica no encontrada' }, 404);
      return json({
        id: 'activity-photo-48', tipo: 'RELEVAMIENTO', estado: 'FINALIZADA', fechaProgramada: null,
        inicio: null, fin: null, fuenteRegistro: 'MOVIL', establecimientoId: 'est-photo', tecnicoId: 'tech-photo',
        creadoPorId: 'photo-user', inspeccionId: null, establecimiento: { id: 'est-photo', nombre: 'Planta fotos' },
        tecnico: { id: 'tech-photo', nombre: 'Técnico', apellido: 'Foto' }, ubicaciones: [],
        evidencias: [{ id: 'evidence-photo-48', tipo: 'FOTO', referencia: '/api/actividades-tecnicas/activity-photo-48/evidencias/activity-photo-48.webp', descripcion: 'Evidencia autorizada', creadoEn: '2026-12-28T12:00:00.000Z' }],
      });
    }
    if (url.pathname === '/api/actividades-tecnicas/activity-photo-48/evidencias/activity-photo-48.webp') {
      if (route.request().headers()['x-organizacion-empresa-id'] !== 'photo-context') return json({ message: 'Evidencia no encontrada' }, 404);
      return route.fulfill({ contentType: 'image/png', body: onePixelPng });
    }
    if (url.pathname.endsWith('/auth/establecimientos')) return json([]);
    return json([]);
  });

  await page.goto('/actividades/activity-photo-48');
  const image = page.getByAltText('Evidencia activity-photo-48.webp');
  await expect(image).toBeVisible();
  await expect(image).toHaveAttribute('src', /^blob:/);
});
