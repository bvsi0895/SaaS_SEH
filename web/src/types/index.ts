// Enums
export type Rol = 'ADMIN_SAAS' | 'ADMIN_EMPRESA' | 'SUPERVISOR' | 'TECNICO';
export type TipoChecklist =
  | 'GENERAL'
  | 'EPP'
  | 'ORDEN_LIMPIEZA'
  | 'RIESGO_QUIMICO'
  | 'MAQUINARIA'
  | 'ERGONOMIA'
  | 'INCENDIO'
  | 'OTRO';
export type EstadoInspeccion =
  'PENDIENTE' | 'EN_PROGRESO' | 'COMPLETADA' | 'CANCELADA';
export type CumplimientoItem =
  'PENDIENTE' | 'CUMPLE' | 'NO_CUMPLE' | 'NO_APLICA' | 'OBSERVACION';
export type NivelRiesgo = 'BAJO' | 'MEDIO' | 'ALTO' | 'CRITICO';
export type EstadoHallazgo = 'PENDIENTE' | 'EN_CORRECCION' | 'SOLUCIONADO';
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
export type FuenteActividadTecnica = 'WEB' | 'MOVIL' | 'MOVIL_OFFLINE' | 'API';
export type MomentoUbicacionActividad = 'INICIO' | 'FIN';

export interface ActividadTecnicaUbicacion {
  id: string;
  momento: MomentoUbicacionActividad;
  latitud: number | null;
  longitud: number | null;
  precisionMetros: number | null;
  origen: 'GPS' | 'DISPOSITIVO' | 'NO_DISPONIBLE';
  estadoVerificacion: 'NO_REGISTRADA' | 'PENDIENTE' | 'VERIFICADA' | 'NO_DISPONIBLE' | 'FUERA_DE_PERIMETRO';
  excepcion: string | null;
  registradoEn: string;
}

export interface ActividadTecnicaEvidencia {
  id: string;
  tipo: 'FOTO' | 'DOCUMENTO' | 'AUDIO' | 'OTRO';
  referencia: string;
  descripcion: string | null;
  creadoEn: string;
}

export interface ActividadTecnica {
  id: string;
  tipo: TipoActividadTecnica;
  estado: EstadoActividadTecnica;
  fechaProgramada: string | null;
  inicio: string | null;
  fin: string | null;
  responsableSectorNombre: string | null;
  responsableSectorCargo: string | null;
  descripcion: string | null;
  observaciones: string | null;
  fuenteRegistro: FuenteActividadTecnica;
  version: number;
  createdAt: string;
  updatedAt: string;
  establecimientoId: string;
  tecnicoId: string;
  creadoPorId: string;
  inspeccionId: string | null;
  establecimiento?: Pick<Establecimiento, 'id' | 'nombre' | 'codigo' | 'direccion' | 'latitud' | 'longitud' | 'radioMetros'>;
  tecnico?: Pick<Usuario, 'id' | 'nombre' | 'apellido' | 'email'>;
  creadoPor?: Pick<Usuario, 'id' | 'nombre' | 'apellido' | 'email'>;
  inspeccion?: Pick<Inspeccion, 'id' | 'estado' | 'fechaHoraInicio' | 'fechaHoraFin'> | null;
  ubicaciones: ActividadTecnicaUbicacion[];
  evidencias: ActividadTecnicaEvidencia[];
}

// Entities
export interface Usuario {
  id: string;
  email: string;
  nombre: string;
  apellido: string;
  rol: Rol;
  activo: boolean;
  empresaId: string | null;
  createdAt: string;
  updatedAt: string;
  organizacionId?: string;
  organizacionEmpresaId?: string;
  rolOrganizacion?: RolOrganizacion;
}

export interface ContextoAutorizado {
  organizacionId: string;
  organizacionEmpresaId: string;
  empresaId: string;
  organizacionMiembroId: string;
  accesoEmpresaId: string;
  rol: Rol;
  rolOrganizacion?: RolOrganizacion;
  organizacionNombre?: string;
  empresaNombre?: string;
}

export type RolOrganizacion =
  'OWNER' | 'ADMIN_ORGANIZACION' | 'AUDITOR_ORGANIZACION';
export type EstadoRelacionEmpresa = 'ACTIVA' | 'SUSPENDIDA' | 'REVOCADA';

export interface Organizacion {
  id: string;
  nombre: string;
  tipo: string;
  logoUrl?: string;
  emailContacto?: string;
  telefono?: string;
  direccion?: string;
  activa: boolean;
  _count?: { miembros: number; empresas: number };
}

export interface EmpresaCliente extends Empresa {
  _count?: { usuarios: number; inspecciones: number; establecimientos: number };
}

export interface OrganizacionEmpresaView {
  id: string;
  estado: EstadoRelacionEmpresa;
  empresa: EmpresaCliente;
}

export interface Establecimiento {
  id: string;
  empresaId: string;
  nombre: string;
  codigo?: string;
  direccion?: string;
  sectores?: string;
  activo: boolean;
  latitud?: number | null;
  longitud?: number | null;
  radioMetros?: number | null;
}

export interface OrganizacionMiembroView {
  id: string;
  usuarioId: string;
  rol: RolOrganizacion;
  activa: boolean;
  usuario: Pick<
    Usuario,
    'id' | 'email' | 'nombre' | 'apellido' | 'rol' | 'activo'
  >;
  accesosEmpresa: Array<{
    id: string;
    rol: Rol;
    activo: boolean;
    empresaId: string;
    organizacionEmpresa: {
      id: string;
      estado: EstadoRelacionEmpresa;
      empresa: { nombre: string };
    };
  }>;
}

export interface Empresa {
  id: string;
  nombre: string;
  cuit: string;
  direccion?: string;
  telefono?: string;
  email?: string;
  logoUrl?: string;
  activa: boolean;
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
  organizacionId: string;
  items?: ChecklistItem[];
  createdAt: string;
  updatedAt: string;
}

export interface InspeccionItem {
  id: string;
  cumplimiento: CumplimientoItem;
  observacion?: string;
  fotosUrls?: string;
  inspeccionId: string;
  checklistItemId: string;
  checklistItem?: ChecklistItem;
  hallazgo?: Hallazgo;
}

export interface Inspeccion {
  id: string;
  sector: string;
  descripcion?: string;
  estado: EstadoInspeccion;
  fechaHoraInicio: string | null;
  fechaHoraFin?: string;
  observaciones?: string;
  firmaUrl?: string;
  empresaId: string;
  usuarioId: string;
  creadoPorId: string;
  asignadoAId: string;
  checklistId: string;
  establecimientoId: string | null;
  ubicacionTexto?: string | null;
  latitud?: number | null;
  longitud?: number | null;
  inicioLatitud?: number | null;
  inicioLongitud?: number | null;
  inicioPrecisionMetros?: number | null;
  inicioUbicacionRegistradaEn?: string | null;
  inicioUbicacionExcepcion?: string | null;
  inicioEstadoVerificacion?: 'NO_REGISTRADA' | 'PENDIENTE' | 'VERIFICADA' | 'NO_DISPONIBLE' | 'FUERA_DE_PERIMETRO' | null;
  finLatitud?: number | null;
  finLongitud?: number | null;
  finPrecisionMetros?: number | null;
  finUbicacionRegistradaEn?: string | null;
  finUbicacionExcepcion?: string | null;
  finEstadoVerificacion?: 'NO_REGISTRADA' | 'PENDIENTE' | 'VERIFICADA' | 'NO_DISPONIBLE' | 'FUERA_DE_PERIMETRO' | null;
  establecimiento?: Pick<Establecimiento, 'id' | 'nombre' | 'codigo' | 'latitud' | 'longitud' | 'radioMetros'> | null;
  fechaProgramada?: string;
  creadoPor?: Usuario;
  asignadoA?: Usuario;
  usuario?: Usuario;
  checklist?: Checklist;
  items?: InspeccionItem[];
  hallazgos?: Hallazgo[];
  _count?: {
    hallazgos: number;
  };
  createdAt: string;
  updatedAt: string;
}

export interface Hallazgo {
  id: string;
  titulo: string;
  descripcion: string;
  nivelRiesgo: NivelRiesgo;
  estado: EstadoHallazgo;
  ubicacionTexto: string;
  latitud?: number | null;
  longitud?: number | null;
  fechaResolucion?: string;
  descripcionSolucion?: string;
  responsableResolucion?: Usuario;
  responsableResolucionTexto?: string;
  responsableResolucionCargo?: string;
  ubicacionGps?: string;
  fotosUrls?: string;
  inspeccionId: string;
  inspeccionItemId?: string;
  inspeccion?: Inspeccion;
  accionesCorrectivas?: AccionCorrectiva[];
  historial?: HallazgoHistorial[];
  createdAt: string;
  updatedAt: string;
}

export interface HallazgoHistorial {
  id: string;
  tipo: 'CREACION' | 'CAMBIO_ESTADO' | 'CORRECCION_INMEDIATA' | 'VERIFICACION';
  estadoAnterior?: EstadoHallazgo;
  estadoNuevo?: EstadoHallazgo;
  descripcion: string;
  evidenciaUrls?: string;
  accionCorrectivaId?: string;
  usuario?: Pick<Usuario, 'id' | 'nombre' | 'apellido'>;
  responsable?: Pick<Usuario, 'id' | 'nombre' | 'apellido'>;
  responsableTexto?: string;
  responsableCargo?: string;
  createdAt: string;
}

export interface AccionCorrectiva {
  id: string;
  descripcion: string;
  fechaCompromiso: string;
  fechaCierre?: string;
  estado: EstadoAccion;
  evidenciaUrl?: string;
  responsableTexto?: string;
  empresaId: string;
  hallazgoId: string;
  responsableId?: string;
  hallazgo?: Hallazgo;
  responsable?: Usuario;
  createdAt: string;
  updatedAt: string;
}

// Auth
export interface LoginCredentials {
  email: string;
  password: string;
}

export interface RegisterData {
  email: string;
  password: string;
  nombre: string;
  apellido: string;
}

export interface AuthResponse {
  accessToken: string;
  refreshToken: string;
  usuario: Usuario;
}

// Dashboard
export interface DashboardKPIs {
  inspeccionesEsteMes: number;
  inspeccionesMesAnterior: number;
  inspeccionesCompletadasEsteMes: number;
  variacionMensual: number | null;
  hallazgosTotal: number;
  hallazgosAbiertos: number;
  hallazgosCriticos: number;
  hallazgosAltos: number;
  hallazgosEnCorreccion: number;
  hallazgosSolucionados: number;
  accionesTotal: number;
  accionesPendientes: number;
  accionesEnProgreso: number;
  accionesResueltas: number;
  accionesVencidas: number;
  tasaCumplimiento: number | null;
}

export interface DashboardTrend {
  mes: string;
  inspecciones: number;
  hallazgos: number;
}

export interface TopSector {
  sector: string;
  inspecciones: number;
  hallazgos: number;
}

export interface ActividadReciente {
  id: string;
  tipo: 'inspeccion' | 'hallazgo' | 'accion';
  descripcion: string;
  fecha: string;
  usuario: string;
}

// API Response types
export interface PaginatedResponse<T> {
  data: T[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}

export interface ApiError {
  message: string;
  statusCode: number;
  error?: string;
}
