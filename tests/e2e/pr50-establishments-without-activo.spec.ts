import { expect, test } from "@playwright/test";

const CONTEXT_ID = "context-pr50";

test("usa establecimientos activos devueltos por auth aunque la respuesta no incluya activo", async ({ page }) => {
  await page.addInitScript(() => localStorage.setItem("accessToken", "pr50-test-token"));
  await page.route("**/api/**", async (route) => {
    const request = route.request();
    const url = new URL(request.url());
    if (request.resourceType() === "script") return route.continue();
    const json = (body: unknown) => route.fulfill({ contentType: "application/json", body: JSON.stringify(body) });

    if (url.pathname.endsWith("/auth/me")) {
      return json({
        id: "admin-pr50",
        email: "admin@seh.local",
        nombre: "Admin",
        apellido: "PR50",
        rol: "ADMIN_EMPRESA",
        activo: true,
        empresaId: "company-pr50",
      });
    }
    if (url.pathname.endsWith("/auth/contextos")) {
      return json([{
        organizacionId: "org-pr50",
        organizacionEmpresaId: CONTEXT_ID,
        empresaId: "company-pr50",
        organizacionMiembroId: "member-pr50",
        accesoEmpresaId: "access-pr50",
        organizacionNombre: "Consultora PR50",
        empresaNombre: "Empresa PR50",
      }]);
    }
    if (url.pathname.endsWith("/auth/establecimientos")) {
      // This is the actual public shape: the endpoint has already restricted the
      // result to active establishments and does not need to expose `activo`.
      return json([{
        id: "est-pr50",
        empresaId: "company-pr50",
        nombre: "Planta activa sin flag",
        codigo: "PR50-01",
      }]);
    }
    if (url.pathname.endsWith("/usuarios/responsables-operativos")) {
      return json([{
        id: "tech-pr50",
        email: "tech@seh.local",
        nombre: "Técnico",
        apellido: "PR50",
        rol: "TECNICO",
        activo: true,
        empresaId: "company-pr50",
      }]);
    }
    if (url.pathname === "/api/actividades-tecnicas" && request.method() === "GET") return json([]);
    return json({});
  });

  await page.goto("/actividades");
  const filter = page.getByRole("combobox", { name: "Establecimiento" });
  await filter.click();
  await expect(page.getByRole("option", { name: /Planta activa sin flag/ })).toBeVisible();
  await page.getByRole("option", { name: /Planta activa sin flag/ }).click();
  await expect(filter).toContainText("Planta activa sin flag");

  await page.goto("/actividades/nueva");
  const selector = page.getByRole("combobox", { name: "Establecimiento" });
  await selector.click();
  await expect(page.getByRole("option", { name: /Planta activa sin flag/ })).toBeVisible();
});
