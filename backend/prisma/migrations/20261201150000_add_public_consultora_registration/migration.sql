ALTER TABLE "usuarios"
  ADD COLUMN "requiereVerificacionEmail" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "emailVerificadoEn" TIMESTAMP(3),
  ADD COLUMN "terminosAceptadosEn" TIMESTAMP(3),
  ADD COLUMN "privacidadAceptadaEn" TIMESTAMP(3);

CREATE TABLE "verificaciones_correo" (
  "id" TEXT NOT NULL,
  "usuarioId" TEXT NOT NULL,
  "tokenHash" TEXT NOT NULL,
  "expiraEn" TIMESTAMP(3) NOT NULL,
  "usadoEn" TIMESTAMP(3),
  "creadoEn" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "verificaciones_correo_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "verificaciones_correo_tokenHash_key" ON "verificaciones_correo"("tokenHash");
CREATE INDEX "verificaciones_correo_usuarioId_expiraEn_idx" ON "verificaciones_correo"("usuarioId", "expiraEn");
CREATE INDEX "verificaciones_correo_usadoEn_idx" ON "verificaciones_correo"("usadoEn");
ALTER TABLE "verificaciones_correo"
  ADD CONSTRAINT "verificaciones_correo_usuarioId_fkey"
  FOREIGN KEY ("usuarioId") REFERENCES "usuarios"("id") ON DELETE CASCADE ON UPDATE CASCADE;
