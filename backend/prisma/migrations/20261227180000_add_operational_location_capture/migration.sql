ALTER TYPE "EstadoVerificacionUbicacion" ADD VALUE IF NOT EXISTS 'FUERA_DE_PERIMETRO';

ALTER TABLE "establecimientos"
  ADD COLUMN "latitud" DOUBLE PRECISION,
  ADD COLUMN "longitud" DOUBLE PRECISION,
  ADD COLUMN "radioMetros" DOUBLE PRECISION;

ALTER TABLE "inspecciones"
  ADD COLUMN "inicioLatitud" DOUBLE PRECISION,
  ADD COLUMN "inicioLongitud" DOUBLE PRECISION,
  ADD COLUMN "inicioPrecisionMetros" DOUBLE PRECISION,
  ADD COLUMN "inicioUbicacionRegistradaEn" TIMESTAMP(3),
  ADD COLUMN "inicioUbicacionExcepcion" TEXT,
  ADD COLUMN "inicioEstadoVerificacion" "EstadoVerificacionUbicacion",
  ADD COLUMN "finLatitud" DOUBLE PRECISION,
  ADD COLUMN "finLongitud" DOUBLE PRECISION,
  ADD COLUMN "finPrecisionMetros" DOUBLE PRECISION,
  ADD COLUMN "finUbicacionRegistradaEn" TIMESTAMP(3),
  ADD COLUMN "finUbicacionExcepcion" TEXT,
  ADD COLUMN "finEstadoVerificacion" "EstadoVerificacionUbicacion";
