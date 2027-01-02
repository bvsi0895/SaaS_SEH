import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import test from 'node:test';
import { execFileSync } from 'node:child_process';

const read = (path) => readFile(new URL(`../../${path}`, import.meta.url), 'utf8');

test('inspection finding photos provide camera and gallery inputs with backend validation', async () => {
  const source = await read('web/src/pages/inspecciones/InspeccionDetailPage.tsx');

  assert.match(source, /Tomar fotografía/);
  assert.match(source, /accept="image\/\*"/);
  assert.match(source, /capture="environment"/);
  assert.match(source, /Elegir de galería/);
  assert.match(source, /accept=\{HALLAZGO_PHOTO_ACCEPT\}/);
  assert.match(source, /HALLAZGO_PHOTO_TYPES = new Set\(\['image\/jpeg', 'image\/png', 'image\/webp'\]\)/);
  assert.match(source, /MAX_HALLAZGO_PHOTO_SIZE = 5 \* 1024 \* 1024/);
  assert.match(source, /HEIC\/HEIF no es compatible/);
  assert.match(source, /No se seleccionó ninguna fotografía/);
  assert.match(source, /Fotografía seleccionada: \{hallazgoPhoto\.name\}/);
});

test('inspection finding keeps editing, corrective action and retry flows', async () => {
  const source = await read('web/src/pages/inspecciones/InspeccionDetailPage.tsx');

  assert.match(source, /UpdateHallazgoDto/);
  assert.match(source, /actualizarHallazgoMutation/);
  assert.match(source, /hallazgosApi\.update/);
  assert.match(source, /setEditingHallazgoId\(existing\?\.id \|\| null\)/);
  assert.match(source, /setEditingAccionId\(existingAction\?\.id \|\| null\)/);
  assert.match(source, /fechaCompromiso: accionFechaCompromiso/);
  assert.match(source, /responsableId: accionResponsableId/);
  assert.match(source, /guardarAccionCorrectiva\(hallazgo\.id/);
  assert.match(source, /El hallazgo ya fue guardado, pero no se pudo crear la acción correctiva/);
  assert.match(source, /invalidateActionQueries\(queryClient, queryScope/);
  assert.match(source, /subirFotoMutation\.isPending/);
});

test('inspection scheduled dates render only fechaProgramada without timezone conversion or fallback', async () => {
  const source = await read('web/src/pages/inspecciones/InspeccionesPage.tsx');

  assert.match(source, /field: 'fechaProgramada'/);
  const detail = await read('web/src/pages/inspecciones/InspeccionDetailPage.tsx');
  assert.match(source, /valueGetter: \(params\) => formatInspectionScheduledDate\(params\.row\.fechaProgramada\)/);
  assert.match(detail, /formatInspectionScheduledDate\(inspeccion\.fechaProgramada\)/);
  const { formatInspectionScheduledDate } = await import('../../web/src/utils/operationalDates.ts');
  assert.equal(formatInspectionScheduledDate(null), '-');
  assert.equal(formatInspectionScheduledDate('2027-01-02T00:00:00.000Z'), '02/01/2027');
  assert.doesNotMatch(source, /HH:mm/);
  assert.doesNotMatch(source, /fechaProgramada \|\| fechaHoraInicio/);
});


test('calendar dates and Buenos Aires visit scheduling are independent of browser timezone', () => {
  const moduleUrl = new URL('../../web/src/utils/operationalDates.ts', import.meta.url).href;
  const script = `import { formatInspectionScheduledDate, serializeOperationalDateTime, formatOperationalDateTime } from ${JSON.stringify(moduleUrl)};
    process.stdout.write(JSON.stringify([
      formatInspectionScheduledDate('2027-01-02T00:00:00.000Z'),
      serializeOperationalDateTime('2027-01-02T00:15'),
      formatOperationalDateTime('2027-01-02T03:15:00.000Z')
    ]));`;
  for (const TZ of ['UTC', 'America/Argentina/Buenos_Aires', 'America/New_York', 'Asia/Tokyo']) {
    const result = JSON.parse(execFileSync(process.execPath, ['--input-type=module', '-e', script], {
      env: { ...process.env, TZ }, encoding: 'utf8',
    }));
    assert.equal(result[0], '02/01/2027', TZ);
    assert.equal(result[1], '2027-01-02T03:15:00.000Z', TZ);
    assert.ok(result[2].includes('02/01/2027') && result[2].includes('00:15'), TZ);
  }
});
