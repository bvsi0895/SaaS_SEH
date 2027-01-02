import { expect, test } from "@playwright/test";

// The business wall clock is Argentina even on a browser in another time zone.
test.use({ timezoneId: "America/New_York" });

const CONTEXT_A = "context-activities-a";
const CONTEXT_B = "context-activities-b";

test("muestra actividades móviles y preserva el filtro de contexto multiempresa", async ({
  page,
}) => {
  const createdPayloads: Record<string, unknown>[] = [];
  const activityUrls: string[] = [];
  const responsibleRequests: URL[] = [];
  await page.addInitScript(() =>
    localStorage.setItem("accessToken", "pr49-test-access-token"),
  );
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.resourceType() === "script") return route.continue();
    const contextId =
      request.headers()["x-organizacion-empresa-id"] || CONTEXT_A;
    const json = (body: unknown) =>
      route.fulfill({
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    if (url.pathname.endsWith("/auth/me"))
      return json({
        id: "admin-49",
        email: "admin@seh.local",
        nombre: "Admin",
        apellido: "E2E",
        rol: "ADMIN_EMPRESA",
        activo: true,
        empresaId: contextId === CONTEXT_B ? "company-b" : "company-a",
      });
    if (url.pathname.endsWith("/auth/contextos"))
      return json([
        {
          organizacionId: "org-49",
          organizacionEmpresaId: CONTEXT_A,
          empresaId: "company-a",
          organizacionMiembroId: "member-49",
          accesoEmpresaId: "access-a",
          organizacionNombre: "Consultora E2E",
          empresaNombre: "Empresa Norte",
        },
        {
          organizacionId: "org-49",
          organizacionEmpresaId: CONTEXT_B,
          empresaId: "company-b",
          organizacionMiembroId: "member-49",
          accesoEmpresaId: "access-b",
          organizacionNombre: "Consultora E2E",
          empresaNombre: "Empresa Sur",
        },
      ]);
    if (url.pathname.endsWith("/auth/establecimientos"))
      return json([
        {
          id: `est-${contextId}`,
          empresaId: contextId === CONTEXT_B ? "company-b" : "company-a",
          nombre: contextId === CONTEXT_B ? "Planta Sur" : "Planta Norte",
          codigo: "E-49",
          activo: true,
        },
      ]);
    if (url.pathname.endsWith("/usuarios/responsables-operativos")) {
      responsibleRequests.push(url);
      return json([
        {
          id: "admin-49", email: "admin@seh.local", nombre: "Admin", apellido: "E2E",
          rol: "ADMIN_EMPRESA", activo: true, empresaId: contextId === CONTEXT_B ? "company-b" : "company-a",
        },
        {
          id: "tech-49",
          email: "tech@seh.local",
          nombre: "Técnico",
          apellido: "E2E",
          rol: "TECNICO",
          activo: true,
          empresaId: contextId === CONTEXT_B ? "company-b" : "company-a",
        },
      ]);
    }
    if (
      url.pathname === "/api/actividades-tecnicas" &&
      request.method() === "POST"
    ) {
      createdPayloads.push(request.postDataJSON() as Record<string, unknown>);
      return json({
        id: `activity-${contextId}-created`,
        tipo: "RELEVAMIENTO",
        estado: "PROGRAMADA",
        fuenteRegistro: "WEB",
        establecimientoId: `est-${contextId}`,
        tecnicoId: "tech-49",
        establecimiento: {
          id: `est-${contextId}`,
          nombre: contextId === CONTEXT_B ? "Planta Sur" : "Planta Norte",
        },
        tecnico: { id: "tech-49", nombre: "Técnico", apellido: "E2E" },
        ubicaciones: [],
        evidencias: [],
      });
    }
    if (
      url.pathname === "/api/actividades-tecnicas" &&
      request.method() === "GET"
    ) {
      activityUrls.push(request.url());
      return json([
        {
          id: `activity-${contextId}`,
          tipo: "RELEVAMIENTO",
          estado: contextId === CONTEXT_B ? "PROGRAMADA" : "FINALIZADA",
          fechaProgramada: "2026-12-10T13:00:00.000Z",
          inicio: "2026-12-10T13:05:00.000Z",
          fin: "2026-12-10T14:00:00.000Z",
          responsableSectorNombre: "Responsable",
          responsableSectorCargo: "Jefe",
          descripcion: "Registro creado desde el celular",
          observaciones: "Observación móvil",
          fuenteRegistro: "MOVIL",
          version: 1,
          createdAt: "2026-12-10T13:00:00.000Z",
          updatedAt: "2026-12-10T14:00:00.000Z",
          establecimientoId: `est-${contextId}`,
          tecnicoId: "tech-49",
          creadoPorId: "tech-49",
          inspeccionId: null,
          establecimiento: {
            id: `est-${contextId}`,
            nombre: contextId === CONTEXT_B ? "Planta Sur" : "Planta Norte",
            codigo: "E-49",
            direccion: "Calle E2E",
          },
          tecnico: {
            id: "tech-49",
            nombre: "Técnico",
            apellido: "E2E",
            email: "tech@seh.local",
          },
          creadoPor: {
            id: "tech-49",
            nombre: "Técnico",
            apellido: "E2E",
            email: "tech@seh.local",
          },
          inspeccion: null,
          ubicaciones: [],
          evidencias: [],
        },
      ]);
    }
    return json({});
  });

  await page.goto("/actividades");
  await expect(
    page.getByRole("heading", { name: "Visitas y actividades técnicas" }),
  ).toBeVisible();
  await expect(page.getByText("Planta Norte")).toBeVisible();
  await expect(page.getByText("Celular")).toBeVisible();
  const establishmentFilter = page.getByRole("combobox", {
    name: "Establecimiento",
  });
  await establishmentFilter.click();
  await page.getByRole("option", { name: /Planta Norte/ }).click();
  await page.getByLabel("Desde").fill("2026-12-10");
  await page.getByLabel("Hasta").fill("2026-12-10");
  await expect
    .poll(() =>
      activityUrls.some(
        (value) =>
          value.includes("fechaDesde=2026-12-10T03:00:00.000Z") &&
          value.includes("fechaHasta=2026-12-11T02:59:59.999Z"),
      ),
    )
    .toBe(true);
  await page.getByLabel("Empresa").click();
  await page.getByRole("option", { name: "Empresa Sur" }).click();
  await expect(establishmentFilter).toHaveText(/\u200b/);
  await expect(page.getByLabel("Desde")).toHaveValue("");
  await expect(page.getByLabel("Hasta")).toHaveValue("");
  await expect(page.getByText("Planta Sur")).toBeVisible();
  await expect(page.getByText("Planta Norte")).toHaveCount(0);

  await page.goto("/actividades/nueva");
  await page.getByLabel("Establecimiento").click();
  await page.getByRole("option", { name: /Planta Sur/ }).click();
  await page.getByLabel("Profesional responsable").click();
  await expect(page.getByRole("option", { name: /Admin E2E \(yo\)/ })).toBeVisible();
  await page.getByRole("option", { name: "Técnico E2E" }).click();
  expect(responsibleRequests.some((url) => url.searchParams.get("establecimientoId") === `est-${CONTEXT_B}`)).toBe(true);
  await page.getByLabel("Fecha y hora programada").fill("2026-12-20T10:30");
  await page.getByLabel("Descripción").fill("Visita programada desde la web");
  await page.getByRole("button", { name: "Programar visita" }).click();
  await expect.poll(() => createdPayloads.length).toBe(1);
  expect(createdPayloads[0]).toEqual(
    expect.objectContaining({
      establecimientoId: `est-${CONTEXT_B}`,
      tecnicoId: "tech-49",
      fuenteRegistro: "WEB",
      fechaProgramada: "2026-12-20T13:30:00.000Z",
    }),
  );
  await page.goto("/actividades/nueva");
  await page.getByLabel("Establecimiento").click();
  await page.getByRole("option", { name: /Planta Sur/ }).click();
  await page.getByLabel("Profesional responsable").click();
  await page.getByRole("option", { name: /Admin E2E \(yo\)/ }).click();
  await page.getByRole("button", { name: "Programar visita" }).click();
  await expect.poll(() => createdPayloads.length).toBe(2);
  expect(createdPayloads[1]).toEqual(expect.objectContaining({ tecnicoId: "admin-49" }));
});
