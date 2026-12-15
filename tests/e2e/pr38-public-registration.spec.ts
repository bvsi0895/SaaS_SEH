import { expect, test } from '@playwright/test';

async function prepareExistingSession(page: import('@playwright/test').Page) {
  await page.addInitScript(() => {
    localStorage.setItem('accessToken', 'existing-access-token');
    localStorage.setItem('refreshToken', 'existing-refresh-token');
    localStorage.setItem('activeOrganizacionEmpresaId', 'existing-context');
  });
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: {
    id: 'existing-user', email: 'existente@seh.test', nombre: 'Usuario', apellido: 'Existente',
    rol: 'ADMIN_EMPRESA', rolOrganizacion: 'OWNER', organizacionId: 'existing-org',
    organizacionEmpresaId: 'existing-context', empresaId: 'existing-company', activo: true,
  } }));
  await page.route('**/api/auth/contextos', (route) => route.fulfill({ json: [{
    organizacionId: 'existing-org', organizacionEmpresaId: 'existing-context', empresaId: 'existing-company',
    organizacionMiembroId: 'existing-member', accesoEmpresaId: 'existing-access', rol: 'ADMIN_EMPRESA',
    rolOrganizacion: 'OWNER', organizacionNombre: 'Consultora existente', empresaNombre: 'Consultora existente',
  }] }));
}

test('permite registrar una consultora y muestra la pantalla de verificación pendiente', async ({ page }) => {
  let payload: Record<string, unknown> | undefined;
  await page.route('**/api/auth/register-consultora', async (route) => {
    payload = route.request().postDataJSON();
    await route.fulfill({ status: 202, json: { message: 'Si los datos son válidos, recibirás un correo para verificar tu cuenta.' } });
  });

  await page.goto('/registrar-consultora');
  await page.getByLabel('Nombre de la consultora').fill('Consultora Horizonte');
  await page.getByLabel('Nombre', { exact: true }).fill('Ana');
  await page.getByLabel('Apellido').fill('Pérez');
  await page.getByLabel('Correo electrónico').fill('ana@horizonte.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('Password123!');
  await page.getByLabel('Repetir contraseña').fill('Password123!');
  await page.getByRole('checkbox').nth(0).check();
  await page.getByRole('checkbox').nth(1).check();
  await page.getByRole('button', { name: 'Crear consultora' }).click();

  await expect(page).toHaveURL(/\/registro-consultora\/pendiente$/);
  await expect(page.getByText('Revisá tu correo')).toBeVisible();
  expect(payload).toMatchObject({
    nombreConsultora: 'Consultora Horizonte',
    password: 'Password123!',
    passwordConfirmation: 'Password123!',
    aceptaTerminos: true,
    aceptaPrivacidad: true,
  });
  expect(payload).not.toHaveProperty('confirmPassword');
});

test('confirma una cuenta mediante el enlace de verificación', async ({ page }) => {
  await page.route('**/api/auth/verify-email', (route) => route.fulfill({ json: { message: 'Correo verificado. Ya podés iniciar sesión.' } }));
  await page.goto('/verificar-correo?token=test-token-12345678901234567890123456789012');
  await expect(page.getByText('Correo confirmado')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Ir a iniciar sesión' })).toBeVisible();
});

test('mantiene una sesión existente al abrir el registro público de consultoras', async ({ page }) => {
  await prepareExistingSession(page);
  let authorization: string | undefined;
  await page.route('**/api/auth/register-consultora', async (route) => {
    authorization = route.request().headers().authorization;
    await route.fulfill({ status: 202, json: { message: 'Si los datos son válidos, recibirás un correo para verificar tu cuenta.' } });
  });

  await page.goto('/registrar-consultora');
  await expect(page.getByRole('heading', { name: 'Crear consultora' })).toBeVisible();
  await page.getByLabel('Nombre de la consultora').fill('Consultora Paralela');
  await page.getByLabel('Nombre', { exact: true }).fill('Laura');
  await page.getByLabel('Apellido').fill('Sesión');
  await page.getByLabel('Correo electrónico').fill('laura@paralela.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('Password123!');
  await page.getByLabel('Repetir contraseña').fill('Password123!');
  await page.getByRole('checkbox').nth(0).check();
  await page.getByRole('checkbox').nth(1).check();
  await page.getByRole('button', { name: 'Crear consultora' }).click();

  await expect(page).toHaveURL(/\/registro-consultora\/pendiente$/);
  expect(authorization).toBeUndefined();
  await expect.poll(() => page.evaluate(() => ({
    accessToken: localStorage.getItem('accessToken'),
    refreshToken: localStorage.getItem('refreshToken'),
    contextId: localStorage.getItem('activeOrganizacionEmpresaId'),
  }))).toEqual({
    accessToken: 'existing-access-token',
    refreshToken: 'existing-refresh-token',
    contextId: 'existing-context',
  });
});

test('procesa el token de verificación con sesión existente sin cambiar la identidad', async ({ page }) => {
  await prepareExistingSession(page);
  let requestBody: { token?: string } | undefined;
  let authorization: string | undefined;
  await page.route('**/api/auth/verify-email', async (route) => {
    requestBody = route.request().postDataJSON();
    authorization = route.request().headers().authorization;
    await route.fulfill({ json: { message: 'Correo verificado. Ya podés iniciar sesión.' } });
  });

  const token = 'test-token-preserved-12345678901234567890123456789012';
  await page.goto(`/verificar-correo?token=${token}`);
  await expect(page.getByText('Correo confirmado')).toBeVisible();
  await expect(page).toHaveURL(new RegExp(`/verificar-correo\\?token=${token}$`));
  expect(requestBody).toEqual({ token });
  expect(authorization).toBeUndefined();
  await expect.poll(() => page.evaluate(() => localStorage.getItem('accessToken'))).toBe('existing-access-token');
});

test('el enlace Registrate del login apunta al registro de consultoras', async ({ page }) => {
  await page.goto('/login');
  await expect(page.getByRole('link', { name: 'Registrate' })).toHaveAttribute('href', '/registrar-consultora');
});

test('abre los documentos legales en una pestaña nueva sin perder el formulario', async ({ page }) => {
  await page.goto('/registrar-consultora');
  await page.getByLabel('Nombre de la consultora').fill('Consultora Parcial');
  await page.getByLabel('Correo electrónico').fill('parcial@seh.test');
  await page.getByLabel('Contraseña', { exact: true }).fill('Password123!');

  const termsPopupPromise = page.waitForEvent('popup');
  await page.getByRole('link', { name: /términos y condiciones/i }).click();
  const termsPopup = await termsPopupPromise;
  await termsPopup.waitForLoadState('domcontentloaded');
  await expect(termsPopup).toHaveURL(/\/terminos$/);
  await expect(termsPopup.getByRole('heading', { name: 'Términos y Condiciones' })).toBeVisible();
  await termsPopup.close();

  await expect(page.getByLabel('Nombre de la consultora')).toHaveValue('Consultora Parcial');
  await expect(page.getByLabel('Correo electrónico')).toHaveValue('parcial@seh.test');
  await expect(page.getByLabel('Contraseña', { exact: true })).toHaveValue('Password123!');

  const privacyPopupPromise = page.waitForEvent('popup');
  await page.getByRole('link', { name: /política de privacidad/i }).click();
  const privacyPopup = await privacyPopupPromise;
  await privacyPopup.waitForLoadState('domcontentloaded');
  await expect(privacyPopup).toHaveURL(/\/privacidad$/);
  await expect(privacyPopup.getByRole('heading', { name: 'Política de Privacidad' })).toBeVisible();
  await privacyPopup.close();

  const storage = await page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
  assertNoPasswordInStorage(storage);
});

function assertNoPasswordInStorage(storage: { local: Record<string, string>; session: Record<string, string> }) {
  const serialized = JSON.stringify(storage).toLowerCase();
  expect(serialized).not.toContain('password123!');
  expect(serialized).not.toContain('confirmpassword');
  for (const bucket of Object.values(storage)) {
    expect(Object.keys(bucket).some((key) => /password/i.test(key))).toBe(false);
  }
}
