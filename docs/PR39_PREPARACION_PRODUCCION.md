# PR #39 — Preparación de producción SaaS

Este documento prepara el despliegue sin modificar InterServer, Caddy, Nginx, `main` ni datos de producción.

## Variables obligatorias

En el `.env` privado del host deben existir, como mínimo:

```env
NODE_ENV=production
PUBLIC_WEB_URL=https://dominio-real.example
SMTP_HOST=smtp.example
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=usuario-smtp
SMTP_PASSWORD=secreto-inyectado-en-el-host
SMTP_FROM=SEH <no-reply@dominio-real.example>
TRUST_PROXY_HOPS=2
RATE_LIMIT_TTL=60
RATE_LIMIT_MAX=100
EMAIL_VERIFICATION_TTL_MINUTES=60
EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS=60
SAAS_TRIAL_DAYS=15
```

Los secretos no se guardan en Git ni se imprimen en errores de arranque. En producción el backend rechaza una configuración incompleta, una URL pública no HTTPS o credenciales SMTP incompletas.

## Preflight

1. Confirmar el commit/imagen que está ejecutando el host y el espacio libre.
2. Confirmar que Caddy existente conserva sus certificados y que Nginx sigue atendiendo el puerto loopback configurado.
3. Validar la configuración sin levantar servicios: `docker compose --env-file .env config --quiet`.
4. Verificar que `PUBLIC_WEB_URL` coincide con el dominio del correo y que SMTP permite TLS/STARTTLS.
5. Confirmar un canal de rollback, acceso SSH y el último backup verificable.

## Backup y actualización

1. Ejecutar `scripts/backup-demo.sh` siguiendo `docs/DEMO_DEPLOYMENT.md` y comprobar el archivo generado.
2. Construir las imágenes y revisar `docker compose ps` antes de reemplazar servicios.
3. Levantar primero PostgreSQL/backend con el `.env` privado; el contenedor aplica sólo migraciones pendientes mediante `prisma migrate deploy`.
4. Esperar el healthcheck de backend y luego actualizar web. No iniciar el perfil `bundled-caddy` cuando el Caddy existente ya publica 80/443.

La migración de PR #39 es aditiva: añade dos versiones legales y el valor de auditoría `TRIAL_INICIADA`. No elimina ni reescribe datos operativos. Se verificó sobre una base compatible con la versión anterior.

## Smoke tests

- `GET /api/health` responde 200.
- El frontend carga por el dominio HTTPS y `/api` conserva el proxy.
- Un registro nuevo devuelve respuesta genérica, no crea acceso antes de verificar y envía el enlace por SMTP.
- Verificar el enlace inicia exactamente 15 días de demo; repetirlo no extiende ni duplica la suscripción.
- Login después de verificar muestra la demo y días restantes.
- `POST /api/auth/register` sin JWT devuelve 401; las altas internas se realizan desde usuarios autorizados.
- Solicitudes concurrentes de una misma IP alcanzan 429 según el límite configurado, sin bloquear otra IP.

## Rollback

Si el smoke test falla, conservar logs sin secretos, detener sólo los servicios de SEH y volver a la imagen anterior compatible. No ejecutar `migrate down` ni eliminar columnas: la migración es retrocompatible con el código anterior. Restaurar la base únicamente desde el backup verificado y con confirmación explícita del responsable.

## Bloqueos pendientes antes de producción

- Completar y aprobar jurídicamente los textos preliminares de `/terminos` y `/privacidad`.
- Confirmar proveedor SMTP, SPF/DKIM/DMARC y destinatario de prueba.
- Confirmar el número real de proxies confiables antes de fijar `TRUST_PROXY_HOPS`.
- Si se escala a múltiples réplicas backend, reemplazar el almacenamiento de throttling en memoria por un store compartido.
