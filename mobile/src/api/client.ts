import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import * as SecureStore from 'expo-secure-store';
import { getSessionGeneration, SESSION_KEYS, clearStoredSession, notifySessionExpired } from '../auth/session';
import {
  canReplayRequest,
  createRefreshCoordinator,
  SessionChangedError,
  type RefreshResult,
  type SessionSnapshot,
} from '../auth/refreshCoordinator';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000/api').replace(/\/$/, '');

export const apiClient = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 30000,
});

type RequestWithSession = InternalAxiosRequestConfig & {
  _retry?: boolean;
  _session?: SessionSnapshot;
};

async function readSession(): Promise<SessionSnapshot> {
  const [accessToken, refreshToken, contextId] = await Promise.all([
    SecureStore.getItemAsync(SESSION_KEYS.accessToken),
    SecureStore.getItemAsync(SESSION_KEYS.refreshToken),
    SecureStore.getItemAsync(SESSION_KEYS.activeContextId),
  ]);
  return { accessToken, refreshToken, contextId, generation: getSessionGeneration() };
}

async function requestRefresh(refreshToken: string): Promise<RefreshResult> {
  const response = await axios.post(`${API_URL}/auth/refresh`, { refreshToken });
  return response.data as RefreshResult;
}

const refreshCoordinator = createRefreshCoordinator({
  readSession,
  refresh: requestRefresh,
  persist: async ({ accessToken, refreshToken }) => {
    await SecureStore.setItemAsync(SESSION_KEYS.accessToken, accessToken);
    await SecureStore.setItemAsync(SESSION_KEYS.refreshToken, refreshToken);
  },
});

apiClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    const session = await readSession();
    (config as RequestWithSession)._session = session;
    if (session.accessToken && config.headers) {
      config.headers.Authorization = `Bearer ${session.accessToken}`;
    }
    if (session.contextId && config.headers) {
      config.headers['X-Organizacion-Empresa-Id'] = session.contextId;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as RequestWithSession;

    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;

      const requestSession = originalRequest._session;
      const currentSession = await readSession();
      if (!requestSession || !currentSession.refreshToken || !canReplayRequest(
        requestSession,
        currentSession,
        { accessToken: currentSession.accessToken || '', refreshToken: currentSession.refreshToken },
      )) {
        return Promise.reject(error);
      }

      try {
        const refreshed = await refreshCoordinator.refresh(requestSession);
        const afterRefresh = await readSession();
        if (!canReplayRequest(requestSession, afterRefresh, refreshed)) {
          return Promise.reject(error);
        }
        if (originalRequest.headers) {
          originalRequest.headers.Authorization = `Bearer ${refreshed.accessToken}`;
          if (afterRefresh.contextId) originalRequest.headers['X-Organizacion-Empresa-Id'] = afterRefresh.contextId;
        }
        return apiClient(originalRequest);
      } catch (refreshError) {
        if (!(refreshError instanceof SessionChangedError)) {
          const stillCurrent = await readSession();
          if (requestSession && canReplayRequest(
            requestSession,
            stillCurrent,
            { accessToken: stillCurrent.accessToken || '', refreshToken: stillCurrent.refreshToken || '' },
          )) {
            await clearStoredSession();
            notifySessionExpired();
          }
        }
        return Promise.reject(error);
      }
    }

    return Promise.reject(error);
  }
);

export default apiClient;
