import axios, { AxiosError, AxiosRequestConfig, InternalAxiosRequestConfig } from 'axios';
import type { ApiError } from '../types';

export type PublicRequestConfig = AxiosRequestConfig & {
  skipAuth?: boolean;
  skipContext?: boolean;
  skipAuthRefresh?: boolean;
};

type InternalRequestConfig = InternalAxiosRequestConfig & PublicRequestConfig;

const API_URL = import.meta.env.VITE_API_URL || '/api';
export const AUTH_SESSION_CHANGED_EVENT = 'seh-auth-session-changed';

export const apiClient = axios.create({
  baseURL: API_URL,
  headers: {
    'Content-Type': 'application/json',
  },
});

// Request interceptor para agregar token
apiClient.interceptors.request.use(
  (config: InternalRequestConfig) => {
    const token = localStorage.getItem('accessToken');
    if (!config.skipAuth && token && config.headers) {
      config.headers.Authorization = `Bearer ${token}`;
    }
    const contextId = localStorage.getItem('activeOrganizacionEmpresaId');
    if (!config.skipContext && contextId && config.headers) {
      config.headers['X-Organizacion-Empresa-Id'] = contextId;
    }
    if (typeof FormData !== 'undefined' && config.data instanceof FormData && config.headers) {
      delete config.headers['Content-Type'];
    }
    return config;
  },
  (error) => Promise.reject(error)
);

// Response interceptor para manejar errores y refresh token
apiClient.interceptors.response.use(
  (response) => response,
  async (error: AxiosError<ApiError>) => {
    const originalRequest = error.config as InternalRequestConfig & { _retry?: boolean };

    // Si es 401 y no es retry, intentar refresh
    if (error.response?.status === 401 && !originalRequest._retry && !originalRequest.skipAuthRefresh) {
      originalRequest._retry = true;

      const refreshToken = localStorage.getItem('refreshToken');
      if (refreshToken) {
        try {
          const response = await axios.post(`${API_URL}/auth/refresh`, {
            refreshToken,
          });

          const { accessToken, refreshToken: newRefreshToken } = response.data;
          localStorage.setItem('accessToken', accessToken);
          localStorage.setItem('refreshToken', newRefreshToken);
          window.dispatchEvent(new Event(AUTH_SESSION_CHANGED_EVENT));

          if (originalRequest.headers) {
            originalRequest.headers.Authorization = `Bearer ${accessToken}`;
          }

          return apiClient(originalRequest);
        } catch {
          // Refresh falló, limpiar tokens y redirigir a login
          localStorage.removeItem('accessToken');
          localStorage.removeItem('refreshToken');
          localStorage.removeItem('activeOrganizacionEmpresaId');
          window.dispatchEvent(new Event(AUTH_SESSION_CHANGED_EVENT));
          window.location.href = '/login';
          return Promise.reject(error);
        }
      }
    }

    return Promise.reject(error);
  }
);

export default apiClient;
