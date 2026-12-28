import apiClient from "./client";
import type {
  ActividadTecnica,
  ActividadTecnicaEvidencia,
  EstadoActividadTecnica,
  TipoActividadTecnica,
} from "../types";

export interface ActividadTecnicaFilters {
  estado?: EstadoActividadTecnica;
  tipo?: TipoActividadTecnica;
  tecnicoId?: string;
  establecimientoId?: string;
  fechaDesde?: string;
  fechaHasta?: string;
}

export interface CreateActividadTecnicaDto {
  tipo: TipoActividadTecnica;
  establecimientoId: string;
  tecnicoId: string;
  fechaProgramada?: string;
  responsableSectorNombre?: string;
  responsableSectorCargo?: string;
  descripcion?: string;
  observaciones?: string;
  fuenteRegistro?: "WEB";
}

export interface UbicacionActividadDto {
  latitud?: number;
  longitud?: number;
  precisionMetros?: number;
  excepcion?: string;
}

export const actividadesApi = {
  list: async (params?: ActividadTecnicaFilters): Promise<ActividadTecnica[]> =>
    (
      await apiClient.get<ActividadTecnica[]>("/actividades-tecnicas", {
        params,
      })
    ).data,

  getById: async (id: string): Promise<ActividadTecnica> =>
    (await apiClient.get<ActividadTecnica>(`/actividades-tecnicas/${id}`)).data,

  create: async (data: CreateActividadTecnicaDto): Promise<ActividadTecnica> =>
    (await apiClient.post<ActividadTecnica>("/actividades-tecnicas", data))
      .data,

  start: async (
    id: string,
    location: UbicacionActividadDto,
  ): Promise<ActividadTecnica> =>
    (
      await apiClient.post<ActividadTecnica>(
        `/actividades-tecnicas/${id}/iniciar`,
        location,
      )
    ).data,

  finish: async (
    id: string,
    location: UbicacionActividadDto,
  ): Promise<ActividadTecnica> =>
    (
      await apiClient.post<ActividadTecnica>(
        `/actividades-tecnicas/${id}/finalizar`,
        location,
      )
    ).data,

  cancel: async (id: string): Promise<ActividadTecnica> =>
    (
      await apiClient.post<ActividadTecnica>(
        `/actividades-tecnicas/${id}/cancelar`,
      )
    ).data,

  getEvidencePhoto: async (id: string, filename: string): Promise<Blob> =>
    (
      await apiClient.get(
        `/actividades-tecnicas/${id}/evidencias/${encodeURIComponent(filename)}`,
        { responseType: "blob" },
      )
    ).data,

  addEvidence: async (
    id: string,
    data: Pick<ActividadTecnicaEvidencia, "tipo" | "referencia"> & {
      descripcion?: string;
    },
  ): Promise<ActividadTecnicaEvidencia> =>
    (
      await apiClient.post<ActividadTecnicaEvidencia>(
        `/actividades-tecnicas/${id}/evidencias`,
        data,
      )
    ).data,
};
