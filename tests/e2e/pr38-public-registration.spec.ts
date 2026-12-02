import { expect, test } from '@playwright/test';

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
