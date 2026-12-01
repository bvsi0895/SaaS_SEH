# PR #38 — Registro autónomo de consultoras

## Flujo

1. `POST /api/auth/register-consultora` valida los datos, acepta términos y privacidad y crea, en una única transacción, la organización, su empresa operativa inicial, el vínculo multiempresa, el usuario `OWNER`, el acceso `ADMIN_EMPRESA` y la suscripción `TRIAL` pendiente de verificación.
2. El usuario queda inactivo hasta verificar su correo. La respuesta pública es uniforme y no confirma si un correo ya existe.
3. El enlace se envía a `PUBLIC_WEB_URL/verificar-correo?token=...`. Sólo se persiste el hash SHA-256 del token; el valor original se envía una vez por SMTP. Si SMTP falla, el token se invalida y el reenvío recupera el registro existente sin crear otro tenant.
4. `POST /api/auth/verify-email` consume el token de forma atómica, habilita el usuario y arranca una única demo de 15 días. Un token vencido, inválido o reutilizado no habilita el acceso.
5. `POST /api/auth/resend-verification` permite reenvío controlado sin enumerar cuentas. El enfriamiento se configura con `EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS`.

El registro público de técnicos (`POST /api/auth/register`) conserva su contrato legacy y no crea consultoras.

## Configuración SMTP

Configurar en el entorno del backend, nunca en el frontend ni en el repositorio:

```env
PUBLIC_WEB_URL=https://seh.example.com
EMAIL_VERIFICATION_TTL_MINUTES=60
EMAIL_VERIFICATION_RESEND_COOLDOWN_SECONDS=60
SMTP_HOST=smtp.example.com
SMTP_PORT=587
SMTP_SECURE=false
SMTP_USER=usuario-smtp
SMTP_PASSWORD=secreto-inyectado-por-el-entorno
SMTP_FROM="SEH <no-reply@example.com>"
```

En producción `SMTP_HOST` es obligatorio. En desarrollo/test sin SMTP, el servicio no envía correo y registra una advertencia para permitir pruebas automatizadas; el despliegue productivo debe configurar un servidor SMTP real.

## Seguridad y aislamiento

- Los endpoints públicos tienen límites específicos de Throttler además del límite global.
- La unicidad de `usuarios.email` y el manejo transaccional de `P2002` protegen contra duplicados y carreras concurrentes.
- El cliente no envía ni decide `organizacionId`, roles ni plan: el backend asigna `OWNER`, `ADMIN_EMPRESA` y `DEMO_15_DIAS`.
- La aceptación guarda las versiones `CURRENT_TERMS_VERSION` y `CURRENT_PRIVACY_VERSION` junto con sus fechas.
- La verificación no entrega tokens JWT. El login y la estrategia JWT bloquean cuentas pendientes.
- `organizacionId` y `empresaId` se generan en servidor; la consulta y el contexto operativo quedan restringidos por las relaciones creadas en la transacción.
- La suscripción vencida se proyecta como `VENCIDA` mediante el estado efectivo existente y el dashboard muestra la indicación de regularización.

## Variables y operación

La migración `20261201150000_add_public_consultora_registration` agrega los datos de aceptación y el almacén de hashes de verificación. Debe aplicarse con el flujo normal de migraciones del entorno correspondiente; no se ejecuta desde este PR en producción.

La integración `backend/integration/public-registration-http.integration.ts` levanta NestJS con PostgreSQL real y comprueba el contrato HTTP completo: rechazo de confirmación distinta, alta `202`, bloqueo previo, verificación, activación de la demo y login.
