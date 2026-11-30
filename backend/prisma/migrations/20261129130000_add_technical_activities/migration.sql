-- Actividades laborales presenciales de técnicos.
-- No modifica inspecciones ni calcula horas declaradas: inicio y fin se
-- asignan exclusivamente desde el servidor en las transiciones de estado.
CREATE TYPE "TipoActividadTecnica" AS ENUM (
  'INSPECCION', 'CAPACITACION', 'INVESTIGACION_ACCIDENTE', 'SEGUIMIENTO',
  'SIMULACRO', 'RELEVAMIENTO', 'REUNION', 'OTRA'
);
CREATE TYPE "EstadoActividadTecnica" AS ENUM ('PROGRAMADA', 'EN_CURSO', 'FINALIZADA', 'CANCELADA');
CREATE TYPE "MomentoUbicacionActividad" AS ENUM ('INICIO', 'FIN');
CREATE TYPE "OrigenUbicacionActividad" AS ENUM ('GPS', 'DISPOSITIVO', 'NO_DISPONIBLE');
CREATE TYPE "EstadoVerificacionUbicacion" AS ENUM ('NO_REGISTRADA', 'PENDIENTE', 'VERIFICADA', 'NO_DISPONIBLE');
CREATE TYPE "FuenteActividadTecnica" AS ENUM ('WEB', 'MOVIL', 'MOVIL_OFFLINE', 'API');
CREATE TYPE "TipoEvidenciaActividad" AS ENUM ('FOTO', 'DOCUMENTO', 'AUDIO', 'OTRO');

CREATE TABLE "actividades_tecnicas" (
  "id" TEXT NOT NULL,
  "tipo" "TipoActividadTecnica" NOT NULL,
  "estado" "EstadoActividadTecnica" NOT NULL DEFAULT 'PROGRAMADA',
  "fechaProgramada" TIMESTAMP(3),
  "inicio" TIMESTAMP(3),
  "fin" TIMESTAMP(3),
  "responsableSectorNombre" TEXT,
  "responsableSectorCargo" TEXT,
  "descripcion" TEXT,
  "observaciones" TEXT,
  "idempotencyKey" TEXT,
  "fuenteRegistro" "FuenteActividadTecnica" NOT NULL DEFAULT 'WEB',
  "version" INTEGER NOT NULL DEFAULT 1,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "organizacionId" TEXT NOT NULL,
  "empresaId" TEXT NOT NULL,
  "organizacionEmpresaId" TEXT NOT NULL,
  "establecimientoId" TEXT NOT NULL,
  "tecnicoId" TEXT NOT NULL,
  "creadoPorId" TEXT NOT NULL,
  "inspeccionId" TEXT,
  CONSTRAINT "actividades_tecnicas_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "actividades_tecnicas_ubicaciones" (
  "id" TEXT NOT NULL,
  "momento" "MomentoUbicacionActividad" NOT NULL,
  "latitud" DOUBLE PRECISION,
  "longitud" DOUBLE PRECISION,
  "precisionMetros" DOUBLE PRECISION,
  "origen" "OrigenUbicacionActividad" NOT NULL,
  "estadoVerificacion" "EstadoVerificacionUbicacion" NOT NULL,
  "excepcion" TEXT,
  "registradoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "actividadId" TEXT NOT NULL,
  CONSTRAINT "actividades_tecnicas_ubicaciones_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "actividades_tecnicas_evidencias" (
  "id" TEXT NOT NULL,
  "tipo" "TipoEvidenciaActividad" NOT NULL,
  "referencia" TEXT NOT NULL,
  "descripcion" TEXT,
  "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "actividadId" TEXT NOT NULL,
  CONSTRAINT "actividades_tecnicas_evidencias_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "actividades_tecnicas_organizacionId_idempotencyKey_key"
  ON "actividades_tecnicas"("organizacionId", "idempotencyKey");
CREATE INDEX "actividades_tecnicas_organizacionId_empresaId_estado_idx"
  ON "actividades_tecnicas"("organizacionId", "empresaId", "estado");
CREATE INDEX "actividades_tecnicas_organizacionEmpresaId_establecimientoId_idx"
  ON "actividades_tecnicas"("organizacionEmpresaId", "establecimientoId");
CREATE INDEX "actividades_tecnicas_tecnicoId_inicio_idx"
  ON "actividades_tecnicas"("tecnicoId", "inicio");
CREATE INDEX "actividades_tecnicas_inspeccionId_idx"
  ON "actividades_tecnicas"("inspeccionId");
CREATE UNIQUE INDEX "actividades_tecnicas_ubicaciones_actividadId_momento_key"
  ON "actividades_tecnicas_ubicaciones"("actividadId", "momento");
CREATE INDEX "actividades_tecnicas_ubicaciones_actividadId_registradoEn_idx"
  ON "actividades_tecnicas_ubicaciones"("actividadId", "registradoEn");
CREATE INDEX "actividades_tecnicas_evidencias_actividadId_creadoEn_idx"
  ON "actividades_tecnicas_evidencias"("actividadId", "creadoEn");

ALTER TABLE "actividades_tecnicas"
  ADD CONSTRAINT "actividades_tecnicas_organizacionId_fkey"
  FOREIGN KEY ("organizacionId") REFERENCES "organizaciones"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "actividades_tecnicas"
  ADD CONSTRAINT "actividades_tecnicas_empresaId_fkey"
  FOREIGN KEY ("empresaId") REFERENCES "empresas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "actividades_tecnicas"
  ADD CONSTRAINT "actividades_tecnicas_organizacionEmpresa_fkey"
  FOREIGN KEY ("organizacionEmpresaId", "organizacionId", "empresaId")
  REFERENCES "organizacion_empresas"("id", "organizacionId", "empresaId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "actividades_tecnicas"
  ADD CONSTRAINT "actividades_tecnicas_establecimiento_fkey"
  FOREIGN KEY ("establecimientoId", "empresaId")
  REFERENCES "establecimientos"("id", "empresaId") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "actividades_tecnicas"
  ADD CONSTRAINT "actividades_tecnicas_tecnicoId_fkey"
  FOREIGN KEY ("tecnicoId") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "actividades_tecnicas"
  ADD CONSTRAINT "actividades_tecnicas_creadoPorId_fkey"
  FOREIGN KEY ("creadoPorId") REFERENCES "usuarios"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "actividades_tecnicas"
  ADD CONSTRAINT "actividades_tecnicas_inspeccionId_fkey"
  FOREIGN KEY ("inspeccionId") REFERENCES "inspecciones"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "actividades_tecnicas_ubicaciones"
  ADD CONSTRAINT "actividades_tecnicas_ubicaciones_actividadId_fkey"
  FOREIGN KEY ("actividadId") REFERENCES "actividades_tecnicas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "actividades_tecnicas_evidencias"
  ADD CONSTRAINT "actividades_tecnicas_evidencias_actividadId_fkey"
  FOREIGN KEY ("actividadId") REFERENCES "actividades_tecnicas"("id") ON DELETE CASCADE ON UPDATE CASCADE;


