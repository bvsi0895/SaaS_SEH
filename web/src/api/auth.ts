import apiClient, { type PublicRequestConfig } from './client';
import type { LoginCredentials, RegisterData, AuthResponse, Usuario, ContextoAutorizado, Establecimiento } from '../types';

export interface RegisterConsultoraInput {
  nombreConsultora: string;
  nombre: string;
  apellido: string;
  email: string;
  password: string;
  passwordConfirmation: string;
  aceptaTerminos: boolean;
  aceptaPrivacidad: boolean;
}

export const authApi = {
  login: async (credentials: LoginCredentials): Promise<AuthResponse> => {
    const response = await apiClient.post<AuthResponse>('/auth/login', credentials);
    return response.data;
  },

  register: async (data: RegisterData): Promise<AuthResponse> => {
    const response = await apiClient.post<AuthResponse>('/auth/register', data);
    return response.data;
  },
  registerConsultora: async (data: RegisterConsultoraInput) => (await apiClient.post<{ message: string }>('/auth/register-consultora', data, publicRequest())).data,
  verifyEmail: async (token: string) => (await apiClient.post<{ message: string }>('/auth/verify-email', { token }, publicRequest())).data,
  resendVerification: async (email: string) => (await apiClient.post<{ message: string }>('/auth/resend-verification', { email }, publicRequest())).data,
  requestPasswordReset: async (email: string) => (await apiClient.post<{ message: string }>('/auth/password-reset/request', { email }, publicRequest())).data,
  confirmPasswordReset: async (token: string, password: string, passwordConfirmation: string) => (await apiClient.post<{ message: string }>('/auth/password-reset/confirm', { token, password, passwordConfirmation }, publicRequest())).data,

  logout: async (): Promise<void> => {
    await apiClient.post('/auth/logout');
  },

  getProfile: async (): Promise<Usuario> => {
    const response = await apiClient.get<Usuario>('/auth/me');
    return response.data;
  },

  getContexts: async (): Promise<ContextoAutorizado[]> => {
    const response = await apiClient.get<ContextoAutorizado[]>('/auth/contextos');
    return response.data;
  },

  getEstablishments: async (): Promise<Establecimiento[]> => {
    const response = await apiClient.get<Establecimiento[]>('/auth/establecimientos');
    return response.data;
  },

  refreshToken: async (refreshToken: string): Promise<AuthResponse> => {
    const response = await apiClient.post<AuthResponse>('/auth/refresh', { refreshToken });
    return response.data;
  },

  changePassword: async (currentPassword: string, newPassword: string): Promise<void> => {
    await apiClient.patch('/usuarios/me/password', { currentPassword, newPassword });
  },
};

function publicRequest(): PublicRequestConfig {
  return { skipAuth: true, skipContext: true, skipAuthRefresh: true };
}
