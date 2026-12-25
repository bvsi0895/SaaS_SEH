import type { AxiosError, AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import {
  canReplayRequest,
  createRefreshCoordinator,
  sameAuthSession,
  SessionChangedError,
  type RefreshCoordinator,
  type RefreshResult,
  type SessionSnapshot,
} from '../auth/refreshCoordinator.ts';

type RequestWithSession = InternalAxiosRequestConfig & {
  _retry?: boolean;
  _session?: SessionSnapshot;
  _replay?: RefreshResult;
};

interface AuthenticatedClientOptions {
  client: AxiosInstance;
  readSession: () => SessionSnapshot | Promise<SessionSnapshot>;
  refresh: (refreshToken: string) => Promise<RefreshResult>;
  persistRefresh: (result: RefreshResult, snapshot: SessionSnapshot) => Promise<boolean>;
  onRefreshFailure: (snapshot: SessionSnapshot) => Promise<void>;
  coordinator?: RefreshCoordinator;
}

function applyCredentials(config: InternalAxiosRequestConfig, accessToken: string | null, contextId: string | null) {
  if (!config.headers) return;
  if (accessToken) config.headers.Authorization = `Bearer ${accessToken}`;
  else delete config.headers.Authorization;
  if (contextId) config.headers['X-Organizacion-Empresa-Id'] = contextId;
  else delete config.headers['X-Organizacion-Empresa-Id'];
}

export function createAuthenticatedClient(options: AuthenticatedClientOptions) {
  const coordinator = options.coordinator || createRefreshCoordinator({
    readSession: options.readSession,
    refresh: options.refresh,
    persist: async (result, snapshot) => options.persistRefresh(result, snapshot),
  });

  options.client.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
    const request = config as RequestWithSession;
    if (request._session && request._replay) {
      const current = await options.readSession();
      if (!canReplayRequest(request._session, current, request._replay)) {
        throw new SessionChangedError();
      }
      // Replay always uses the original request context and the exact token returned by its refresh.
      applyCredentials(config, request._replay.accessToken, request._session.contextId);
      return config;
    }

    const session = await options.readSession();
    request._session = session;
    applyCredentials(config, session.accessToken, session.contextId);
    return config;
  });

  options.client.interceptors.response.use(
    (response) => response,
    async (error: AxiosError) => {
      const originalRequest = error.config as RequestWithSession | undefined;
      if (error.response?.status !== 401 || !originalRequest || originalRequest._retry) {
        return Promise.reject(error);
      }

      const requestSession = originalRequest._session;
      const currentSession = await options.readSession();
      if (!requestSession || !currentSession.refreshToken || !sameAuthSession(requestSession, currentSession)) {
        return Promise.reject(error);
      }

      originalRequest._retry = true;
      try {
        const refreshed = await coordinator.refresh(requestSession);
        const afterRefresh = await options.readSession();
        if (!canReplayRequest(requestSession, afterRefresh, refreshed)) {
          return Promise.reject(error);
        }

        originalRequest._replay = refreshed;
        try {
          return await options.client(originalRequest);
        } catch (replayError) {
          if (replayError instanceof SessionChangedError) return Promise.reject(error);
          return Promise.reject(replayError);
        }
      } catch (refreshError) {
        if (!(refreshError instanceof SessionChangedError)) {
          await options.onRefreshFailure(requestSession);
        }
        return Promise.reject(error);
      }
    },
  );

  return options.client;
}
