ALTER TYPE "EventoSuscripcionSaaS" ADD VALUE IF NOT EXISTS 'TRIAL_INICIADA';

ALTER TABLE "usuarios"
  ADD COLUMN "terminosVersion" TEXT,
  ADD COLUMN "privacidadVersion" TEXT;
