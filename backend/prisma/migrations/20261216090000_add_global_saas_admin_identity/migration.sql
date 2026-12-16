-- Permite una identidad global de Administrador SaaS sin pertenecer a una empresa.
-- La autorización efectiva continúa dependiendo de administradores_saas.
ALTER TYPE "Rol" ADD VALUE 'ADMIN_SAAS';

ALTER TABLE "usuarios" ALTER COLUMN "empresaId" DROP NOT NULL;
