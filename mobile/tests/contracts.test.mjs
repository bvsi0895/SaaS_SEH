import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const read = (file) => fs.readFileSync(path.join(root, file), 'utf8');

test('el entorno de preview apunta al backend HTTPS de demo', () => {
  const env = read('.env.example');
  const eas = JSON.parse(read('eas.json'));
  assert.match(env, /EXPO_PUBLIC_API_URL=https:\/\/seh-demo\.creativewebsite\.com\.ar\/api/);
  assert.equal(eas.build.preview.env.EXPO_PUBLIC_API_URL, 'https://seh-demo.creativewebsite.com.ar/api');
  assert.equal(eas.build.preview.android.buildType, 'apk');
});

test('las dependencias de Expo SDK 50 son explícitas y compatibles con pnpm aislado', () => {
  const pkg = JSON.parse(read('package.json'));
  assert.equal(pkg.dependencies.expo, '~50.0.0');
  assert.equal(pkg.dependencies['babel-preset-expo'], '~10.0.2');
  assert.equal(pkg.dependencies['react-native'], '0.73.6');
  assert.equal(pkg.dependencies['@react-native/assets-registry'], '0.73.1');
  assert.equal(pkg.dependencies['expo-camera'], '~14.1.3');
  assert.equal(pkg.dependencies['expo-modules-core'], undefined);
});

test('la capa HTTP envía el contexto autorizado y coordina refresh concurrente', () => {
  const client = read('src/api/client.ts');
  assert.match(read('src/api/authenticatedClient.ts'), /X-Organizacion-Empresa-Id/);
  assert.match(client, /createAuthenticatedClient/);
  assert.match(read('src/api/authenticatedClient.ts'), /_replay/);
  assert.match(client, /notifySessionExpired/);
});

test('la sesión móvil rechaza identidades globales sin contexto operativo', () => {
  const auth = read('src/contexts/AuthContext.tsx');
  assert.match(auth, /OperationalAccessError/);
  assert.match(auth, /if \(!available\.length\)/);
  assert.match(auth, /isAuthenticated: !!user && !!activeContextId/);
});

test('las capacidades operativas se conectan a endpoints existentes del backend', () => {
  const activities = read('src/api/actividades.ts');
  const inspections = read('src/api/inspecciones.ts');
  assert.match(activities, /\/actividades-tecnicas/);
  assert.match(activities, /\/iniciar/);
  assert.match(activities, /\/finalizar/);
  assert.match(activities, /\/evidencias/);
  assert.match(inspections, /\/inspecciones/);
  assert.match(inspections, /\/iniciar/);
  assert.match(inspections, /establecimientoId: string/);
});

test('las visitas mobile permiten seleccionar fecha/hora y capturar evidencia', () => {
  const createActivity = read('app/actividad/nueva.tsx');
  const detail = read('app/actividad/[id].tsx');
  assert.match(createActivity, /@react-native-community\/datetimepicker/);
  assert.match(createActivity, /fechaProgramada: scheduledAt/);
  assert.match(detail, /launchCameraAsync/);
  assert.match(detail, /launchImageLibraryAsync/);
  assert.match(detail, /uploadEvidencePhoto/);
  assert.doesNotMatch(detail, /Referencia interna/);
  assert.match(detail, /Fecha programada/);
});

test('inspecciones y actividades capturan ubicación al iniciar y finalizar', () => {
  const inspection = read('app/inspeccion/[id].tsx');
  const inspectionApi = read('src/api/inspecciones.ts');
  const location = read('src/api/location.ts');
  assert.match(inspection, /captureActivityLocation/);
  assert.match(inspectionApi, /iniciar: async \(id: string, location/);
  assert.match(inspectionApi, /\.\.\.location/);
  assert.match(location, /requestForegroundPermissionsAsync/);
  assert.match(location, /excepcion/);
});

test('no se versionan artefactos de firma ni credenciales', () => {
  const gitignore = read('../.gitignore');
  assert.match(gitignore, /\*\.jks/);
  assert.match(gitignore, /\*\.p8/);
  assert.match(gitignore, /\.env\.\*/);
  assert.doesNotMatch(read('eas.json'), /privateKey|password|token|secret/i);
});

test('los recursos gráficos declarados en app.json están presentes', () => {
  const app = JSON.parse(read('app.json'));
  for (const resource of [app.expo.icon, app.expo.splash.image, app.expo.android.adaptiveIcon.foregroundImage, app.expo.web.favicon]) {
    assert.equal(fs.existsSync(path.join(root, resource)), true, resource);
  }
});
