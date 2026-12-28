export interface SessionSnapshot {
  accessToken: string | null;
  refreshToken: string | null;
  contextId: string | null;
  contextGeneration: number;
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

export function sameAuthSession(a: SessionSnapshot, b: SessionSnapshot) {
  return a.generation === b.generation
    && a.refreshToken === b.refreshToken;
}

export function canReplayRequest(
  requestSession: SessionSnapshot,
  currentSession: SessionSnapshot,
  refreshed: RefreshResult,
) {
  return requestSession.generation === currentSession.generation
    && requestSession.contextId === currentSession.contextId
    && requestSession.contextGeneration === currentSession.contextGeneration
    && (currentSession.refreshToken === requestSession.refreshToken
      || currentSession.refreshToken === refreshed.refreshToken);
}

export interface RefreshCoordinatorDependencies {
  readSession: () => SessionSnapshot | Promise<SessionSnapshot>;
  refresh: (refreshToken: string) => Promise<RefreshResult>;
  persist: (result: RefreshResult, snapshot: SessionSnapshot) => Promise<boolean>;
}

export interface RefreshCoordinator {
  refresh: (snapshot: SessionSnapshot) => Promise<RefreshResult>;
}

export function createRefreshCoordinator(dependencies: RefreshCoordinatorDependencies) {
  let inFlight: { key: string; promise: Promise<RefreshResult> } | null = null;

  return {
    async refresh(snapshot: SessionSnapshot) {
      if (!snapshot.refreshToken) throw new SessionChangedError();

      // Refresh tokens belong to the authenticated identity, not to an operational context.
      // Contexts therefore share one in-flight refresh and cannot consume a rotated token twice.
      const key = `${snapshot.generation}:${snapshot.refreshToken}`;
      if (inFlight?.key === key) return inFlight.promise;

      const promise = (async () => {
        const before = await dependencies.readSession();
        if (!sameAuthSession(snapshot, before)) throw new SessionChangedError();

        const result = await dependencies.refresh(snapshot.refreshToken as string);
        const after = await dependencies.readSession();
        if (!sameAuthSession(snapshot, after)) throw new SessionChangedError();

        if (!await dependencies.persist(result, snapshot)) throw new SessionChangedError();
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
