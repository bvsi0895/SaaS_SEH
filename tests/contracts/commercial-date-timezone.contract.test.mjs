import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';

const read = (path) => readFile(path, 'utf8');

test('commercial dates use a UTC canonical instant and UTC presentation', async () => {
  const [backendDate, controller, service, frontendDate, dashboard, adminPage, notification] = await Promise.all([
    read('backend/src/saas/commercial-date.ts'),
    read('backend/src/saas/saas.controller.ts'),
    read('backend/src/saas/saas-commercial.service.ts'),
    read('web/src/utils/commercialDates.ts'),
    read('web/src/pages/dashboard/DashboardPage.tsx'),
    read('web/src/pages/saas-admin/SaasAdminPage.tsx'),
    read('backend/src/saas/saas-expiry-notification.service.ts'),
  ]);

  assert.match(backendDate, /Date\.UTC\(year, month - 1, day, COMMERCIAL_DATE_HOUR_UTC\)/);
  assert.match(backendDate, /function commercialDaysRemaining/);
  assert.match(controller, /parseCommercialDate\(dto\.finPeriodo\)/);
  assert.match(service, /normalizeCommercialDate\(finPeriodo\)/);
  assert.match(service, /sameCommercialDate\(current\.finPeriodo, normalizedFinPeriodo\)/);
  assert.match(frontendDate, /timeZone: 'UTC'/);
  assert.match(frontendDate, /function formatAdministrativeTimestamp/);
  assert.match(frontendDate, /timeZone: 'America\/Argentina\/Buenos_Aires'/);
  assert.match(frontendDate, /isCommercialDateTodayOrFuture/);
  assert.match(dashboard, /formatCommercialDate\(value, 'long'\)/);
  assert.match(adminPage, /formatCommercialDate\(subscription\.estado/);
  assert.match(adminPage, /formatAdministrativeTimestamp\(subscription\.inicio\)/);
  assert.match(adminPage, /formatAdministrativeTimestamp\(entry\.creadoEn\)/);
  assert.match(notification, /timeZone: 'UTC'/);
});

test('the date input remains a calendar-date payload instead of a browser Date conversion', async () => {
  const page = await read('web/src/pages/saas-admin/SaasAdminPage.tsx');
  assert.match(page, /type="date"[\s\S]*value=\{finPeriodo\}/);
  assert.match(page, /saasApi\.activate\(selectedId, \{[\s\S]*finPeriodo: finPeriodo \|\| undefined/);
  assert.match(page, /saasApi\.renew\(selectedId, \{[\s\S]*finPeriodo,/);
});
