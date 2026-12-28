import apiClient from './client';
import type {
  ActividadTecnica,
  EstadoActividadTecnica,
  TipoActividadTecnica,
  TipoEvidenciaActividad,
  ActividadEvidencia,
} from '../types';

export interface CreateActividadDto {
  tipo: TipoActividadTecnica;
  establecimientoId: string;
  inspeccionId?: string;
  fechaProgramada?: string;
  responsableSectorNombre?: string;
  responsableSectorCargo?: string;
  descripcion?: string;
  observaciones?: string;
  idempotencyKey?: string;
  fuenteRegistro: 'MOVIL';
}

export interface ActivityLocation {
  latitud?: number;
  longitud?: number;
  precisionMetros?: number;
  excepcion?: string;
}

export const actividadesApi = {
  list: async (estado?: EstadoActividadTecnica): Promise<ActividadTecnica[]> => {
    const response = await apiClient.get<ActividadTecnica[]>('/actividades-tecnicas', {
      params: estado ? { estado } : undefined,
    });
    return response.data;
  },

  getById: async (id: string): Promise<ActividadTecnica> => {
    const response = await apiClient.get<ActividadTecnica>(`/actividades-tecnicas/${id}`);
    return response.data;
  },

  create: async (data: CreateActividadDto): Promise<ActividadTecnica> => {
    const response = await apiClient.post<ActividadTecnica>('/actividades-tecnicas', data);
    return response.data;
  },

  start: async (id: string, location: ActivityLocation): Promise<ActividadTecnica> => {
    const response = await apiClient.post<ActividadTecnica>(`/actividades-tecnicas/${id}/iniciar`, location);
    return response.data;
  },

  finish: async (id: string, location: ActivityLocation): Promise<ActividadTecnica> => {
    const response = await apiClient.post<ActividadTecnica>(`/actividades-tecnicas/${id}/finalizar`, location);
    return response.data;
  },

  cancel: async (id: string): Promise<ActividadTecnica> => {
    const response = await apiClient.post<ActividadTecnica>(`/actividades-tecnicas/${id}/cancelar`);
    return response.data;
  },

  addEvidence: async (
    id: string,
    data: { tipo: TipoEvidenciaActividad; referencia: string; descripcion?: string },
  ): Promise<ActividadEvidencia> => {
    const response = await apiClient.post<ActividadEvidencia>(`/actividades-tecnicas/${id}/evidencias`, data);
    return response.data;
  },

  uploadEvidencePhoto: async (id: string, uri: string, descripcion?: string): Promise<ActividadEvidencia> => {
    const formData = new FormData();
    formData.append('file', { uri, name: `actividad-${Date.now()}.jpg`, type: 'image/jpeg' } as any);
    if (descripcion?.trim()) formData.append('descripcion', descripcion.trim());
    const response = await apiClient.post<ActividadEvidencia>(`/actividades-tecnicas/${id}/evidencias/foto`, formData, {
      headers: { 'Content-Type': 'multipart/form-data' },
    });
    return response.data;
  },
};
