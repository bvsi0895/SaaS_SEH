import { expect, test } from '@playwright/test';

test('solicita recuperación sin revelar si el correo existe', async ({ page }) => {
  let payload: Record<string, unknown> | undefined;
  await page.route('**/api/auth/password-reset/request', async (route) => {
    payload = route.request().postDataJSON();
    await route.fulfill({ status: 202, json: { message: 'Si el correo corresponde a una cuenta activa, recibirás instrucciones para recuperar el acceso.' } });
  });

  await page.goto('/login');
  await page.getByRole('link', { name: '¿Olvidaste tu contraseña?' }).click();
  await expect(page).toHaveURL(/\/recuperar-contrasena$/);
  await page.getByLabel('Correo electrónico').fill('ana@seh.test');
  await page.getByRole('button', { name: 'Enviar enlace' }).click();
  await expect(page.getByText(/Si el correo corresponde/)).toBeVisible();
  expect(payload).toEqual({ email: 'ana@seh.test' });
});

test('establece una contraseña y muestra el mensaje de token vencido', async ({ page }) => {
  let payload: Record<string, unknown> | undefined;
  await page.route('**/api/auth/password-reset/confirm', async (route) => {
    payload = route.request().postDataJSON();
    await route.fulfill({ json: { message: 'Contraseña actualizada. Ya podés iniciar sesión.' } });
  });

  await page.goto('/restablecer-contrasena?token=reset-token-12345678901234567890123456789012');
  await page.getByLabel('Nueva contraseña').fill('NewPassword123!');
  await page.getByLabel('Repetir contraseña').fill('NewPassword123!');
  await page.getByRole('button', { name: 'Establecer contraseña' }).click();
  await expect(page.getByText(/Contraseña actualizada/)).toBeVisible();
  expect(payload).toEqual({ token: 'reset-token-12345678901234567890123456789012', password: 'NewPassword123!', passwordConfirmation: 'NewPassword123!' });

  await page.route('**/api/auth/password-reset/confirm', (route) => route.fulfill({ status: 400, json: { message: 'El enlace de recuperación no es válido o expiró' } }));
  await page.reload();
  await page.getByLabel('Nueva contraseña').fill('NewPassword123!');
  await page.getByLabel('Repetir contraseña').fill('NewPassword123!');
  await page.getByRole('button', { name: 'Establecer contraseña' }).click();
  await expect(page.getByText(/no es válido o expiró/)).toBeVisible();
});

test('abre el enlace de recuperación con sesión activa sin enviar su identidad ni perderla', async ({ page }) => {
  let authorization: string | undefined;
  await page.addInitScript(() => {
    localStorage.setItem('accessToken', 'active-user-access');
    localStorage.setItem('refreshToken', 'active-user-refresh');
  });
  await page.route('**/api/auth/me', (route) => route.fulfill({ json: { id: 'active-user', email: 'active@seh.test', nombre: 'Active', apellido: 'User', rol: 'ADMIN_EMPRESA', activo: true, empresaId: 'company-a' } }));
  await page.route('**/api/auth/contextos', (route) => route.fulfill({ json: [] }));
  await page.route('**/api/auth/password-reset/confirm', async (route) => {
    authorization = route.request().headers().authorization;
    await route.fulfill({ json: { message: 'Contraseña actualizada. Ya podés iniciar sesión.' } });
  });

  await page.goto('/restablecer-contrasena?token=reset-token-12345678901234567890123456789012');
  await expect(page.getByRole('heading', { name: 'Nueva contraseña' })).toBeVisible();
  await page.getByLabel('Nueva contraseña').fill('NewPassword123!');
  await page.getByLabel('Repetir contraseña').fill('NewPassword123!');
  await page.getByRole('button', { name: 'Establecer contraseña' }).click();
  await expect(page.getByText(/Contraseña actualizada/)).toBeVisible();
  expect(authorization).toBeUndefined();
  await expect.poll(() => page.evaluate(() => ({ access: localStorage.getItem('accessToken'), refresh: localStorage.getItem('refreshToken') }))).toEqual({ access: 'active-user-access', refresh: 'active-user-refresh' });
});
