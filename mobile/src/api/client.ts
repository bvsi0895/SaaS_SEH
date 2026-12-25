import axios, { AxiosError, InternalAxiosRequestConfig } from 'axios';
import * as SecureStore from 'expo-secure-store';
import { SESSION_KEYS, clearStoredSession, notifySessionExpired } from '../auth/session';

export const API_URL = (process.env.EXPO_PUBLIC_API_URL || 'http://localhost:3000/api').replace(/\/$/, '');

export const apiClient = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
  timeout: 30000,
});

// Request interceptor
apiClient.interceptors.request.use(
  async (config: InternalAxiosRequestConfig) => {
    const token = await SecureStore.getItemAsync(SESSION_KEYS.accessToken);
    if (token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    const contextId = await SecureStore.getItemAsync(SESSION_KEYS.activeContextId);
    if (contextId && config.headers) {
      config.headers['X-Organizacion-Empresa-Id'] = contextId;
    }
    return config;
  },
  (error) => Promise.reject(error)
);

let refreshPromise: Promise<string> | null = null;

async function refreshAccessToken(refreshToken: string) {
  const response = await axios.post(`${API_URL}/auth/refresh`, { refreshToken });
  const { accessToken, refreshToken: newRefreshToken } = response.data as {
    accessToken: string;
    refreshToken: string;
  };
  await SecureStore.setItemAsync(SESSION_KEYS.accessToken, accessToken);
  await SecureStore.setItemAsync(SESSION_KEYS.refreshToken, newRefreshToken);
  return accessToken;
}

// Response interceptor
apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError) => {
    const originalRequest = error.config as InternalAxiosRequestConfig & { _retry?: boolean };

    if (error.response?.status === 401 && !originalRequest._retry) {
      originalRequest._retry = true;

      const refreshToken = await SecureStore.getItemAsync(SESSION_KEYS.refreshToken);
      if (refreshToken) {
        try {
          refreshPromise ??= refreshAccessToken(refreshToken).finally(() => {
            refreshPromise = null;
          });
          const accessToken = await refreshPromise;

          if (originalRequest.headers) {
            originalRequest.headers.Authorization = `Bearer ${accessToken}`;
          }

          return apiClient(originalRequest);
        } catch {
          await clearStoredSession();
          notifySessionExpired();
          return Promise.reject(error);
        }
      }
    }

    return Promise.reject(error);
  }
);

export default apiClient;
