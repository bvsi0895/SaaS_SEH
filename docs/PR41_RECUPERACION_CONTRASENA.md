# PR41 — Recuperación segura de contraseña

## Auditoría de la autenticación existente

La base ya contaba con `tokenVersion`, validación de esa versión en `JwtStrategy`,
revocación de `refreshToken` al cambiar una contraseña y verificación de correo
para el registro público (PR28, PR38 y PR39). PR41 reutiliza esas reglas. La
infraestructura SMTP que estaba embebida en el correo de verificación se extrajo
a `NotificationsModule`/`SmtpEmailService` para evitar duplicar transportes y
mantener un único punto de configuración.

## API

- `POST /api/auth/password-reset/request` recibe `{ "email": "..." }` y siempre
  devuelve el mismo mensaje público, tanto para cuentas elegibles como para
  direcciones desconocidas, inactivas o no verificadas.
- `POST /api/auth/password-reset/confirm` recibe `token`, `password` y
  `passwordConfirmation`. El token es de un solo uso y el servidor devuelve un
  error genérico para tokens inválidos, vencidos o ya utilizados.

La solicitud aplica el throttler por IP y un cooldown por cuenta. Un advisory
lock de PostgreSQL serializa la emisión por usuario. La confirmación vuelve a
leer el token dentro de un advisory lock y lo consume con una actualización
condicional, por lo que dos confirmaciones concurrentes no pueden cambiar la
contraseña dos veces.

El envío SMTP se dispara después de reservar la solicitud y no forma parte del
tiempo de respuesta HTTP. La respuesta pública vuelve inmediatamente con el
mismo mensaje, incluso si el proveedor SMTP está lento o no disponible.

## Token, sesiones y auditoría

El token se genera con `randomBytes(32)` y sólo se persiste su hash SHA-256.
Nunca se guarda en logs, metadata de auditoría ni almacenamiento del navegador.
Al confirmar, se incrementa `tokenVersion` y se elimina `refreshToken`, lo que
invalida sesiones y refresh tokens anteriores. También se invalidan, dentro de
la misma transacción, todos los enlaces de recuperación todavía activos. El
cambio de contraseña autenticado aplica la misma invalidación y advisory lock.
Los eventos de seguridad se registran sin credenciales ni tokens. Si SMTP
falla, el token queda invalidado de forma asíncrona y la respuesta sigue siendo
uniforme; el usuario puede solicitar otro enlace luego del cooldown.

Las rutas de recuperación son públicas aunque exista una sesión local. Sus
llamadas omiten el bearer token y conservan intactos los tokens de la sesión
activa, de modo que un enlace dirigido a otra cuenta no mezcla identidades. Un
Administrador SaaS autorizado también puede solicitar recuperación sin empresa
operativa.

## Configuración

Se reutilizan `SMTP_HOST`, `SMTP_PORT`, `SMTP_SECURE`, `SMTP_USER`,
`SMTP_PASSWORD`, `SMTP_FROM` y `PUBLIC_WEB_URL`. Las variables nuevas son:

- `PASSWORD_RESET_TTL_MINUTES` — vencimiento del enlace; por defecto 60 minutos.
- `PASSWORD_RESET_RESEND_COOLDOWN_SECONDS` — intervalo mínimo entre solicitudes
  para una cuenta; por defecto 60 segundos.

En producción, el arranque ya exige la configuración SMTP obligatoria. Los
valores de ejemplo no contienen secretos. La migración
`20261202110000_add_password_recovery` crea las tablas de solicitudes y
auditoría; debe ejecutarse mediante el procedimiento normal de despliegue, nunca
contra producción desde esta rama.

## Pruebas y límites conocidos

Se cubren contratos, Jest, integración PostgreSQL y E2E Chromium en desktop y
móvil. La entrega del correo sigue dependiendo del SMTP configurado: una caída
del proveedor no revela la existencia de la cuenta, invalida el enlace fallido y
requiere reintentar después del cooldown. La protección del buzón de correo y la
política de soporte para recuperación fuera de banda quedan fuera de PR41.
