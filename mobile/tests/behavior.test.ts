import test from 'node:test';
import assert from 'node:assert/strict';
import {
  canReplayRequest,
  createRefreshCoordinator,
  SessionChangedError,
  type RefreshResult,
  type SessionSnapshot,
} from '../src/auth/refreshCoordinator.ts';
import {
  canStartInspection,
  createIdempotencyKeyFactory,
  hasRequiredEstablishment,
  startInspectionIfPending,
} from '../src/domain/mobileBehaviors.ts';

function session(overrides: Partial<SessionSnapshot> = {}): SessionSnapshot {
  return {
    accessToken: 'access-a',
    refreshToken: 'refresh-a',
    contextId: 'context-a',
    generation: 1,
    ...overrides,
  };
}

test('una actividad reutiliza la misma clave en reintentos', () => {
  const keyFactory = createIdempotencyKeyFactory('mobile', () => 1700000000000, () => 0.25);
  assert.equal(keyFactory(), keyFactory());
  assert.match(keyFactory(), /^mobile-1700000000000-/);
});

test('la validación de inspección exige establecimiento y permite iniciar pendientes', () => {
  assert.equal(hasRequiredEstablishment(undefined), false);
  assert.equal(hasRequiredEstablishment(''), false);
  assert.equal(hasRequiredEstablishment('est-1'), true);
  assert.equal(canStartInspection('PENDIENTE'), true);
  assert.equal(canStartInspection('EN_PROGRESO'), false);
});

test('el inicio de una inspección pendiente invoca la operación real una sola vez', async () => {
  let calls = 0;
  const result = await startInspectionIfPending('PENDIENTE', async () => {
    calls += 1;
    return { id: 'inspection-1', estado: 'EN_PROGRESO' };
  });
  assert.deepEqual(result, { id: 'inspection-1', estado: 'EN_PROGRESO' });
  assert.equal(calls, 1);

  await assert.rejects(
    startInspectionIfPending('EN_PROGRESO', async () => {
      calls += 1;
      return result;
    }),
    /Sólo se pueden iniciar inspecciones pendientes/,
  );
  assert.equal(calls, 1);
});

test('dos respuestas 401 de la misma sesión comparten un único refresh', async () => {
  let current = session();
  let refreshCalls = 0;
  let persistCalls = 0;
  let releaseRefresh!: (result: RefreshResult) => void;
  const refreshResult = new Promise<RefreshResult>((resolve) => { releaseRefresh = resolve; });
  const coordinator = createRefreshCoordinator({
    readSession: () => current,
    refresh: async () => {
      refreshCalls += 1;
      return refreshResult;
    },
    persist: async (result) => {
      persistCalls += 1;
      current = { ...current, accessToken: result.accessToken, refreshToken: result.refreshToken };
    },
  });

  const first = coordinator.refresh(current);
  const second = coordinator.refresh(current);
  releaseRefresh({ accessToken: 'access-b', refreshToken: 'refresh-b' });

  const [a, b] = await Promise.all([first, second]);
  assert.deepEqual(a, b);
  assert.equal(refreshCalls, 1);
  assert.equal(persistCalls, 1);
  assert.equal(canReplayRequest(session(), current, a), true);
});

test('un cambio de contexto cancela el refresh y no persiste tokens antiguos', async () => {
  let current = session();
  let persistCalls = 0;
  let releaseRefresh!: (result: RefreshResult) => void;
  const refreshResult = new Promise<RefreshResult>((resolve) => { releaseRefresh = resolve; });
  const coordinator = createRefreshCoordinator({
    readSession: () => current,
    refresh: async () => refreshResult,
    persist: async () => { persistCalls += 1; },
  });

  const pending = coordinator.refresh(current);
  current = session({ contextId: 'context-b' });
  releaseRefresh({ accessToken: 'old-access', refreshToken: 'old-refresh' });

  await assert.rejects(pending, SessionChangedError);
  assert.equal(persistCalls, 0);
});

test('un cambio de identidad nunca reenvía la solicitud bajo la sesión nueva', async () => {
  let current = session();
  let releaseRefresh!: (result: RefreshResult) => void;
  const refreshResult = new Promise<RefreshResult>((resolve) => { releaseRefresh = resolve; });
  const coordinator = createRefreshCoordinator({
    readSession: () => current,
    refresh: async () => refreshResult,
    persist: async () => undefined,
  });

  const pending = coordinator.refresh(current);
  current = session({ refreshToken: 'refresh-user-b', generation: 2 });
  releaseRefresh({ accessToken: 'old-access', refreshToken: 'old-refresh' });

  await assert.rejects(pending, SessionChangedError);
  assert.equal(canReplayRequest(session(), current, { accessToken: 'old-access', refreshToken: 'old-refresh' }), false);
});
