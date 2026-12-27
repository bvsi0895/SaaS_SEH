import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import axios from 'axios';
import {
  canReplayRequest,
  createRefreshCoordinator,
  SessionChangedError,
  type RefreshResult,
  type SessionSnapshot,
} from '../src/auth/refreshCoordinator.ts';
import { createAuthenticatedClient } from '../src/api/authenticatedClient.ts';
import {
  canStartInspection,
  createIdempotencyKeyFactory,
  hasRequiredEstablishment,
  startInspectionIfPending,
  formatScheduledDate,
  serializeScheduledDate,
} from '../src/domain/mobileBehaviors.ts';

function session(overrides: Partial<SessionSnapshot> = {}): SessionSnapshot {
  return {
    accessToken: 'access-a',
    refreshToken: 'refresh-a',
    contextId: 'context-a',
    contextGeneration: 1,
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

test('serializa y presenta la fecha programada de forma estable', () => {
  const date = new Date('2027-01-31T15:45:00.000Z');
  assert.equal(serializeScheduledDate(date), '2027-01-31T15:45:00.000Z');
  assert.match(formatScheduledDate(date), /2027/);
  assert.match(formatScheduledDate(null), /Sin fecha/);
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
      return true;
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

test('un cambio de contexto comparte el refresh pero bloquea el replay del contexto anterior', async () => {
  let current = session();
  let persistCalls = 0;
  let releaseRefresh!: (result: RefreshResult) => void;
  const refreshResult = new Promise<RefreshResult>((resolve) => { releaseRefresh = resolve; });
  const coordinator = createRefreshCoordinator({
    readSession: () => current,
    refresh: async () => refreshResult,
    persist: async () => {
      persistCalls += 1;
      return true;
    },
  });

  const pending = coordinator.refresh(current);
  current = session({ contextId: 'context-b' });
  releaseRefresh({ accessToken: 'old-access', refreshToken: 'old-refresh' });

  const result = await pending;
  assert.equal(result.refreshToken, 'old-refresh');
  assert.equal(persistCalls, 1);
  assert.equal(canReplayRequest(session(), current, result), false);
});

test('un cambio de identidad nunca reenvía la solicitud bajo la sesión nueva', async () => {
  let current = session();
  let releaseRefresh!: (result: RefreshResult) => void;
  const refreshResult = new Promise<RefreshResult>((resolve) => { releaseRefresh = resolve; });
  const coordinator = createRefreshCoordinator({
    readSession: () => current,
    refresh: async () => refreshResult,
    persist: async () => true,
  });

  const pending = coordinator.refresh(current);
  current = session({ refreshToken: 'refresh-user-b', generation: 2 });
  releaseRefresh({ accessToken: 'old-access', refreshToken: 'old-refresh' });

  await assert.rejects(pending, SessionChangedError);
  assert.equal(canReplayRequest(session(), current, { accessToken: 'old-access', refreshToken: 'old-refresh' }), false);
});

test('contextos distintos comparten una sola renovación del mismo refresh token', async () => {
  let current = session();
  let refreshCalls = 0;
  let releaseRefresh!: (result: RefreshResult) => void;
  const refreshResult = new Promise<RefreshResult>((resolve) => { releaseRefresh = resolve; });
  const coordinator = createRefreshCoordinator({
    readSession: () => current,
    refresh: async () => {
      refreshCalls += 1;
      return refreshResult;
    },
    persist: async (result) => {
      current = { ...current, accessToken: result.accessToken, refreshToken: result.refreshToken };
      return true;
    },
  });

  const first = coordinator.refresh(current);
  const secondSnapshot = session({ contextId: 'context-b', contextGeneration: 2 });
  current = secondSnapshot;
  const second = coordinator.refresh(secondSnapshot);
  releaseRefresh({ accessToken: 'access-b', refreshToken: 'refresh-b' });

  await Promise.all([first, second]);
  assert.equal(refreshCalls, 1);
});

function startTestServer(handler: (request: http.IncomingMessage, response: http.ServerResponse) => void) {
  const server = http.createServer(handler);
  return new Promise<{ server: http.Server; baseURL: string }>((resolve) => {
    server.listen(0, '127.0.0.1', () => {
      const address = server.address() as { port: number };
      resolve({ server, baseURL: `http://127.0.0.1:${address.port}` });
    });
  });
}

test('el interceptor HTTP conserva token y contexto originales durante el replay', async () => {
  const requests: { authorization?: string; context?: string }[] = [];
  const { server, baseURL } = await startTestServer((_request, response) => {
    requests.push({
      authorization: _request.headers.authorization,
      context: _request.headers['x-organizacion-empresa-id'] as string | undefined,
    });
    if (requests.length === 1) {
      response.writeHead(401).end();
      return;
    }
    response.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify({ ok: true }));
  });

  try {
    let current = session();
    const coordinator = createRefreshCoordinator({
      readSession: () => current,
      refresh: async () => ({ accessToken: 'access-b', refreshToken: 'refresh-b' }),
      persist: async (result) => {
        current = { ...current, accessToken: result.accessToken, refreshToken: result.refreshToken };
        return true;
      },
    });
    const client = createAuthenticatedClient({
      client: axios.create({ baseURL }),
      readSession: () => current,
      refresh: async () => ({ accessToken: 'unused', refreshToken: 'unused' }),
      persistRefresh: async () => true,
      onRefreshFailure: async () => undefined,
      coordinator,
    });

    const result = await client.get('/protected');
    assert.deepEqual(result.data, { ok: true });
    assert.deepEqual(requests, [
      { authorization: 'Bearer access-a', context: 'context-a' },
      { authorization: 'Bearer access-b', context: 'context-a' },
    ]);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});

test('el interceptor no reenvía una solicitud si el contexto cambió durante el refresh', async () => {
  let requestCount = 0;
  const { server, baseURL } = await startTestServer((_request, response) => {
    requestCount += 1;
    response.writeHead(401).end();
  });

  try {
    let current = session();
    let releaseRefresh!: (result: RefreshResult) => void;
    let markRefreshStarted!: () => void;
    const refreshStarted = new Promise<void>((resolve) => { markRefreshStarted = resolve; });
    const refreshResult = new Promise<RefreshResult>((resolve) => { releaseRefresh = resolve; });
    const coordinator = createRefreshCoordinator({
      readSession: () => current,
      refresh: async () => {
        markRefreshStarted();
        return refreshResult;
      },
      persist: async (result) => {
        current = { ...current, accessToken: result.accessToken, refreshToken: result.refreshToken };
        return true;
      },
    });
    const client = createAuthenticatedClient({
      client: axios.create({ baseURL }),
      readSession: () => current,
      refresh: async () => ({ accessToken: 'unused', refreshToken: 'unused' }),
      persistRefresh: async () => true,
      onRefreshFailure: async () => undefined,
      coordinator,
    });

    const pending = client.get('/protected');
    await refreshStarted;
    current = session({ contextId: 'context-b', contextGeneration: 2 });
    releaseRefresh({ accessToken: 'access-b', refreshToken: 'refresh-b' });

    await assert.rejects(pending, (error: any) => error.response?.status === 401);
    assert.equal(requestCount, 1);
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
  }
});
