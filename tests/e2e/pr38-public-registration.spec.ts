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
