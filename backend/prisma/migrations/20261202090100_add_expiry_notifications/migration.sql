CREATE TYPE "EstadoNotificacionSuscripcionSaaS" AS ENUM ('PENDIENTE', 'ENVIADA', 'ERROR');

CREATE TABLE "notificaciones_vencimiento_saas" (
    "id" TEXT NOT NULL,
    "suscripcionId" TEXT NOT NULL,
    "organizacionId" TEXT NOT NULL,
    "tipo" TEXT NOT NULL,
    "fechaObjetivo" TIMESTAMP(3) NOT NULL,
    "diasAnticipacion" INTEGER NOT NULL,
    "estado" "EstadoNotificacionSuscripcionSaaS" NOT NULL DEFAULT 'PENDIENTE',
    "destinatarios" TEXT NOT NULL,
    "enviadoEn" TIMESTAMP(3),
    "ultimoError" TEXT,
    "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "actualizadoEn" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "notificaciones_vencimiento_saas_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "notificaciones_vencimiento_saas_suscripcionId_tipo_fechaObjetivo_key"
  ON "notificaciones_vencimiento_saas"("suscripcionId", "tipo", "fechaObjetivo");
CREATE INDEX "notificaciones_vencimiento_saas_estado_fechaObjetivo_idx"
  ON "notificaciones_vencimiento_saas"("estado", "fechaObjetivo");
CREATE INDEX "notificaciones_vencimiento_saas_organizacionId_creadoEn_idx"
  ON "notificaciones_vencimiento_saas"("organizacionId", "creadoEn");

ALTER TABLE "notificaciones_vencimiento_saas" ADD CONSTRAINT "notificaciones_vencimiento_saas_suscripcionId_fkey"
  FOREIGN KEY ("suscripcionId") REFERENCES "suscripciones_saas"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "notificaciones_vencimiento_saas" ADD CONSTRAINT "notificaciones_vencimiento_saas_organizacionId_fkey"
  FOREIGN KEY ("organizacionId") REFERENCES "organizaciones"("id") ON DELETE CASCADE ON UPDATE CASCADE;
