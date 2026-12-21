CREATE TYPE "EventoSeguridad" AS ENUM (
  'RECUPERACION_SOLICITADA',
  'RECUPERACION_ENVIADA',
  'RECUPERACION_ENVIO_FALLIDO',
  'RECUPERACION_COMPLETADA',
  'RECUPERACION_TOKEN_INVALIDO'
);

CREATE TABLE "solicitudes_recuperacion_contrasena" (
  "id" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiraEn" TIMESTAMP(3) NOT NULL,
  "usadoEn" TIMESTAMP(3),
  "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "solicitudes_recuperacion_contrasena_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "auditoria_seguridad" (
  "id" TEXT NOT NULL,
  "usuarioId" TEXT,
  "evento" "EventoSeguridad" NOT NULL,
  "metadata" JSONB,
  "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "auditoria_seguridad_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "solicitudes_recuperacion_contrasena_tokenHash_key"
  ON "solicitudes_recuperacion_contrasena"("tokenHash");
CREATE INDEX "solicitudes_recuperacion_contrasena_usuarioId_creadoEn_idx"
  ON "solicitudes_recuperacion_contrasena"("usuarioId", "creadoEn");
CREATE INDEX "solicitudes_recuperacion_contrasena_usuarioId_expiraEn_idx"
  ON "solicitudes_recuperacion_contrasena"("usuarioId", "expiraEn");
CREATE INDEX "solicitudes_recuperacion_contrasena_usadoEn_idx"
  ON "solicitudes_recuperacion_contrasena"("usadoEn");
CREATE INDEX "auditoria_seguridad_usuarioId_creadoEn_idx"
  ON "auditoria_seguridad"("usuarioId", "creadoEn");
CREATE INDEX "auditoria_seguridad_evento_creadoEn_idx"
  ON "auditoria_seguridad"("evento", "creadoEn");

ALTER TABLE "solicitudes_recuperacion_contrasena"
  ADD CONSTRAINT "solicitudes_recuperacion_contrasena_usuarioId_fkey"
  FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "auditoria_seguridad"
  ADD CONSTRAINT "auditoria_seguridad_usuarioId_fkey"
  FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE SET NULL ON UPDATE CASCADE;
