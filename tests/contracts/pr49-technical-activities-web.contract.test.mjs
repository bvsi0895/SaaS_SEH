import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const root = new URL("../../", import.meta.url);
const read = (path) => readFile(new URL(path, root), "utf8");

test("PR49 publica actividades técnicas dentro del menú y las rutas protegidas", async () => {
  const [app, layout, page] = await Promise.all([
    read("web/src/App.tsx"),
    read("web/src/layouts/MainLayout.tsx"),
    read("web/src/pages/actividades/ActividadesPage.tsx"),
  ]);
  assert.match(app, /path="actividades"/);
  assert.match(app, /path="actividades\/nueva"/);
  assert.match(app, /path="actividades\/:id"/);
  assert.match(layout, /Visitas y actividades técnicas/);
  assert.match(page, /Empresa/);
  assert.match(page, /label="Establecimiento"/);
  assert.match(page, /fechaDesde/);
  assert.match(page, /fechaHasta/);
  assert.match(page, /fuenteRegistro/);
});

test("PR49 consume el contrato existente y muestra sincronización, ubicación e historial", async () => {
  const [api, detail, create, dates] = await Promise.all([
    read("web/src/api/actividades.ts"),
    read("web/src/pages/actividades/ActividadDetailPage.tsx"),
    read("web/src/pages/actividades/NuevaActividadPage.tsx"),
    read("web/src/utils/operationalDates.ts"),
  ]);
  for (const endpoint of [
    "/actividades-tecnicas",
    "/iniciar",
    "/finalizar",
    "/cancelar",
  ]) {
    assert.match(api, new RegExp(endpoint.replaceAll("/", "\\/")));
  }
  assert.match(api, /fechaDesde/);
  assert.match(api, /fechaHasta/);
  assert.match(dates, /America\/Argentina\/Buenos_Aires/);
  assert.match(dates, /operationalDateRange/);
  assert.match(detail, /Historial de ubicación/);
  assert.match(detail, /observaciones/);
  assert.match(detail, /fuenteRegistro/);
  assert.match(create, /tecnicoId/);
  assert.match(create, /establecimientoId/);
  assert.match(create, /fuenteRegistro: ["']WEB["']/);
});

test("PR49 conserva el contexto operativo en cada solicitud y limpia filtros al cambiar empresa", async () => {
  const [page, client, auth] = await Promise.all([
    read("web/src/pages/actividades/ActividadesPage.tsx"),
    read("web/src/api/client.ts"),
    read("web/src/api/auth.ts"),
  ]);
  assert.match(page, /setEstablecimientoId\(""\)/);
  assert.match(page, /setFechaDesde\(""\)/);
  assert.match(client, /X-Organizacion-Empresa-Id/);
  assert.match(auth, /auth\/establecimientos/);
});
