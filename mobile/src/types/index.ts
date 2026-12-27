// Enums
export type Rol = 'ADMIN_SAAS' | 'ADMIN_EMPRESA' | 'SUPERVISOR' | 'TECNICO';
export type TipoChecklist = 'GENERAL' | 'EPP' | 'ORDEN_LIMPIEZA' | 'RIESGO_QUIMICO' | 'MAQUINARIA' | 'ERGONOMIA' | 'INCENDIO' | 'OTRO';
export type EstadoInspeccion = 'PENDIENTE' | 'EN_PROGRESO' | 'COMPLETADA' | 'CANCELADA';
export type CumplimientoItem = 'PENDIENTE' | 'CUMPLE' | 'NO_CUMPLE' | 'NO_APLICA' | 'OBSERVACION';
export type NivelRiesgo = 'BAJO' | 'MEDIO' | 'ALTO' | 'CRITICO';
export type EstadoAccion = 'PENDIENTE' | 'EN_PROGRESO' | 'RESUELTA' | 'VENCIDA';
export type TipoActividadTecnica =
  | 'INSPECCION'
  | 'CAPACITACION'
  | 'INVESTIGACION_ACCIDENTE'
  | 'SEGUIMIENTO'
  | 'SIMULACRO'
  | 'RELEVAMIENTO'
  | 'REUNION'
  | 'OTRA';
export type EstadoActividadTecnica = 'PROGRAMADA' | 'EN_CURSO' | 'FINALIZADA' | 'CANCELADA';
export type TipoEvidenciaActividad = 'FOTO' | 'DOCUMENTO' | 'AUDIO' | 'OTRO';

// Entities
export interface Usuario {
  id: string;
  email: string;
  nombre: string;
  apellido: string;
  rol: Rol;
  activo: boolean;
  empresaId: string | null;
  organizacionId?: string;
  organizacionEmpresaId?: string;
}

export interface ContextoAutorizado {
  organizacionId: string;
  organizacionEmpresaId: string;
  empresaId: string;
  organizacionMiembroId: string;
  accesoEmpresaId: string;
  rol: Rol;
  organizacionNombre?: string;
  empresaNombre?: string;
}

export interface Empresa {
  id: string;
  nombre: string;
  cuit: string;
  logoUrl?: string;
}

export interface ChecklistItem {
  id: string;
  descripcion: string;
  orden: number;
  obligatorio: boolean;
  checklistId: string;
}

export interface Checklist {
  id: string;
  nombre: string;
  descripcion?: string;
  tipo: TipoChecklist;
  activo: boolean;
  items?: ChecklistItem[];
}

export interface InspeccionItem {
  id: string;
  cumplimiento: CumplimientoItem;
  observacion?: string;
  fotosUrls?: string;
  checklistItemId: string;
  checklistItem?: ChecklistItem;
}

export interface Inspeccion {
  id: string;
  sector: string;
  descripcion?: string;
  estado: EstadoInspeccion;
  fechaHoraInicio: string;
  fechaHoraFin?: string;
  inicioLatitud?: number | null;
  inicioLongitud?: number | null;
  inicioPrecisionMetros?: number | null;
  inicioUbicacionRegistradaEn?: string | null;
  inicioUbicacionExcepcion?: string | null;
  inicioEstadoVerificacion?: string | null;
  finLatitud?: number | null;
  finLongitud?: number | null;
  finPrecisionMetros?: number | null;
  finUbicacionRegistradaEn?: string | null;
  finUbicacionExcepcion?: string | null;
  finEstadoVerificacion?: string | null;
  observaciones?: string;
  usuario?: Usuario;
  checklist?: Checklist;
  items?: InspeccionItem[];
  hallazgos?: Hallazgo[];
  _count?: { hallazgos: number };
}

export interface Hallazgo {
  id: string;
  titulo: string;
  descripcion: string;
  nivelRiesgo: NivelRiesgo;
  ubicacionTexto: string;
  ubicacionGps?: string;
  fotosUrls?: string;
  inspeccionId: string;
  inspeccion?: Inspeccion;
  accionesCorrectivas?: AccionCorrectiva[];
}

export interface AccionCorrectiva {
  id: string;
  descripcion: string;
  fechaCompromiso: string;
  fechaCierre?: string;
  estado: EstadoAccion;
  hallazgo?: Hallazgo;
  responsable?: Usuario;
  responsableTexto?: string;
}

// Auth
export interface LoginCredentials {
  email: string;
  password: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  usuario: Usuario;
}

// Dashboard
export interface DashboardStats {
  inspeccionesHoy: number;
  inspeccionesEnProgreso: number;
  hallazgosPendientes: number;
  accionesPendientes: number;
}

export interface Establecimiento {
  id: string;
  nombre: string;
  codigo?: string;
  direccion?: string;
  latitud?: number | null;
  longitud?: number | null;
  radioMetros?: number | null;
}

export interface ActividadTecnica {
  id: string;
  tipo: TipoActividadTecnica;
  estado: EstadoActividadTecnica;
  fechaProgramada?: string;
  inicio?: string;
  fin?: string;
  responsableSectorNombre?: string;
  responsableSectorCargo?: string;
  descripcion?: string;
  observaciones?: string;
  establecimiento?: Establecimiento;
  tecnico?: Usuario;
  inspeccion?: Pick<Inspeccion, 'id' | 'estado' | 'fechaHoraInicio' | 'fechaHoraFin'>;
  ubicaciones?: ActividadUbicacion[];
  evidencias?: ActividadEvidencia[];
}

export interface ActividadUbicacion {
  momento: 'INICIO' | 'FIN';
  latitud?: number;
  longitud?: number;
  precisionMetros?: number;
  excepcion?: string;
}

export interface ActividadEvidencia {
  id: string;
  tipo: TipoEvidenciaActividad;
  referencia: string;
  descripcion?: string;
  creadoEn: string;
}
