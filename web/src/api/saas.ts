import axios from 'axios';
import apiClient from './client';

export type SaasSubscriptionState = 'TRIAL' | 'ACTIVA' | 'SUSPENDIDA' | 'VENCIDA' | 'CANCELADA';

export interface SaasPlan {
  id: string;
  codigo: string;
  nombre: string;
  maxUsuarios: number;
  maxEmpresas: number;
  activo: boolean;
}

export interface SaasSubscriptionStatus {
  id: string;
  organizacionId: string;
  estado: SaasSubscriptionState;
  estadoEfectivo: SaasSubscriptionState;
  inicio: string;
  finPeriodo: string | null;
  pruebaFinalizaEn: string | null;
  diasRestantes: number | null;
  motivo: string | null;
  plan: SaasPlan;
}

export interface SaasOrganization {
  id: string;
  nombre: string;
  tipo: string;
  activa: boolean;
  miembros: number;
  empresas: number;
  suscripcion: SaasSubscriptionStatus | null;
}

export interface SaasAuditEntry {
  id: string;
  suscripcionId: string;
  organizacionId: string;
  actorUsuarioId: string | null;
  evento: string;
  estadoAnterior: SaasSubscriptionState | null;
  estadoNuevo: SaasSubscriptionState | null;
  planAnteriorId: string | null;
  planNuevoId: string | null;
  motivo: string | null;
  creadoEn: string;
}

export interface StartTrialInput {
  planId?: string;
  dias: number;
  motivo: string;
}

export interface ActivateSubscriptionInput {
  planId?: string;
  finPeriodo?: string;
  motivo: string;
}

export interface RenewSubscriptionInput {
  planId?: string;
  finPeriodo: string;
  motivo: string;
}

export const saasApi = {
  getOwnStatus: async () => (await apiClient.get<SaasSubscriptionStatus>('/saas/cuenta/estado')).data,
  listPlans: async () => (await apiClient.get<SaasPlan[]>('/saas/admin/planes')).data,
  listOrganizations: async () => (await apiClient.get<SaasOrganization[]>('/saas/admin/organizaciones')).data,
  getOrganization: async (id: string) => (await apiClient.get<SaasSubscriptionStatus>(`/saas/admin/organizaciones/${id}`)).data,
  listAudit: async (id: string) => (await apiClient.get<SaasAuditEntry[]>(`/saas/admin/organizaciones/${id}/auditoria`)).data,
  startTrial: async (id: string, input: StartTrialInput) => (await apiClient.post<SaasSubscriptionStatus>(`/saas/admin/organizaciones/${id}/prueba`, input)).data,
  activate: async (id: string, input: ActivateSubscriptionInput) => (await apiClient.post<SaasSubscriptionStatus>(`/saas/admin/organizaciones/${id}/activar`, input)).data,
  renew: async (id: string, input: RenewSubscriptionInput) => (await apiClient.post<SaasSubscriptionStatus>(`/saas/admin/organizaciones/${id}/renovar`, input)).data,
  suspend: async (id: string, motivo: string) => (await apiClient.post<SaasSubscriptionStatus>(`/saas/admin/organizaciones/${id}/suspender`, { motivo })).data,
  cancel: async (id: string, motivo: string) => (await apiClient.post<SaasSubscriptionStatus>(`/saas/admin/organizaciones/${id}/cancelar`, { motivo })).data,
};

export function isSaasForbidden(error: unknown) {
  return axios.isAxiosError(error) && error.response?.status === 403;
}

export function isSaasNotFound(error: unknown) {
  return axios.isAxiosError(error) && error.response?.status === 404;
}

export function saasErrorMessage(error: unknown, fallback = 'No se pudo completar la solicitud.') {
  if (axios.isAxiosError<{ message?: string | string[] }>(error)) {
    const message = error.response?.data?.message;
    if (Array.isArray(message)) return message.join('. ');
    if (message) return message;
    if (error.response?.status === 403) return 'Tu usuario no tiene autorización de Administrador SaaS.';
    if (error.response?.status === 401) return 'La sesión expiró. Volvé a iniciar sesión.';
  }
  return fallback;
}
