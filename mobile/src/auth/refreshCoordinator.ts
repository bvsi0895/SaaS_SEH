export interface SessionSnapshot {
  accessToken: string | null;
  refreshToken: string | null;
  contextId: string | null;
  generation: number;
}

export interface RefreshResult {
  accessToken: string;
  refreshToken: string;
}

export class SessionChangedError extends Error {
  constructor() {
    super('La sesión o el contexto cambiaron durante la renovación');
    this.name = 'SessionChangedError';
  }
}

export function sameSession(a: SessionSnapshot, b: SessionSnapshot) {
  return a.generation === b.generation
    && a.refreshToken === b.refreshToken
    && a.contextId === b.contextId;
}

export function canReplayRequest(
  requestSession: SessionSnapshot,
  currentSession: SessionSnapshot,
  refreshed: RefreshResult,
) {
  return requestSession.generation === currentSession.generation
    && requestSession.contextId === currentSession.contextId
    && (currentSession.refreshToken === requestSession.refreshToken
      || currentSession.refreshToken === refreshed.refreshToken);
}

interface RefreshCoordinatorDependencies {
  readSession: () => SessionSnapshot | Promise<SessionSnapshot>;
  refresh: (refreshToken: string) => Promise<RefreshResult>;
  persist: (result: RefreshResult) => Promise<void>;
}

export function createRefreshCoordinator(dependencies: RefreshCoordinatorDependencies) {
  let inFlight: { key: string; promise: Promise<RefreshResult> } | null = null;

  return {
    async refresh(snapshot: SessionSnapshot) {
      if (!snapshot.refreshToken) throw new SessionChangedError();

      const key = `${snapshot.generation}:${snapshot.refreshToken}:${snapshot.contextId || ''}`;
      if (inFlight?.key === key) return inFlight.promise;

      const promise = (async () => {
        const before = await dependencies.readSession();
        if (!sameSession(snapshot, before)) throw new SessionChangedError();

        const result = await dependencies.refresh(snapshot.refreshToken as string);
        const after = await dependencies.readSession();
        if (!sameSession(snapshot, after)) throw new SessionChangedError();

        await dependencies.persist(result);
        return result;
      })();

      inFlight = { key, promise };
      promise.finally(() => {
        if (inFlight?.promise === promise) inFlight = null;
      }).catch(() => undefined);
      return promise;
    },
  };
}
