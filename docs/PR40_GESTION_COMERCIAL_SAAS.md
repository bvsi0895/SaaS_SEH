# PR40 — Gestión comercial de suscripciones SaaS

## Auditoría previa

PR35 ya aporta el control de suscripciones, planes, autorización `AdministradorSaaS`, auditoría y aislamiento por organización. PR37 reutiliza esos endpoints en `/saas-admin`; PR38 crea consultoras con una demo de 15 días y PR39 completa SMTP, verificación de correo, rate limiting y recuperación del registro persistido. PR40 no duplica esos recursos: agrega días restantes, renovación, notificaciones y la operación idempotente de conversión/administración.

## Cambios

- `GET /api/saas/admin/organizaciones` y `GET /api/saas/admin/organizaciones/:id` ahora exponen `diasRestantes`, calculado desde la fecha persistida y no desde el reloj del navegador.
- `POST /api/saas/admin/organizaciones/:id/activar` convierte una demo en activa respetando el plan y la fecha de vencimiento. Las transiciones inválidas devuelven conflicto.
- `POST /api/saas/admin/organizaciones/:id/renovar` recibe `finPeriodo`, `planId` opcional y `motivo`. No acorta períodos vigentes, conserva `LEGACY_COMPAT` y es idempotente para el mismo plan/fecha.
- Todas las operaciones comerciales usan la autorización existente `SaasAdminGuard`, bloquean por organización con `pg_advisory_xact_lock` y escriben auditoría en la misma transacción.
- Un job horario reserva cada aviso mediante la clave única `(suscripcionId, tipo, fechaObjetivo)` antes de enviar SMTP. Si el scheduler estuvo interrumpido, sólo se procesa la ventana más reciente que sigue vigente; no se recuperan en bloque los recordatorios atrasados. Las suscripciones vencidas, suspendidas o canceladas quedan fuera. La suscripción se vuelve a leer después del advisory lock para descartar renovaciones o conversiones que hayan reemplazado el período candidato. Los envíos exitosos y errores quedan auditados; un error no se reintenta automáticamente para evitar duplicados.

## Configuración

```dotenv
SAAS_EXPIRY_NOTIFICATIONS_ENABLED=true
SAAS_EXPIRY_NOTIFICATION_DAYS=7,3,1
```

El servicio usa `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` y `SMTP_FROM` ya documentados por PR39. En producción la configuración SMTP sigue siendo obligatoria; ningún secreto se incorpora al repositorio.

## Migraciones

- `20261202090000_add_saas_commercial_events`: eventos de renovación, idempotencia y notificación.
- `20261202090100_add_expiry_notifications`: enum y tabla de reservas de notificación, con índices, clave única y claves foráneas.

Se deben aplicar con el procedimiento de migraciones existente en un entorno controlado. No se ejecutaron migraciones en producción.

## Pruebas y riesgos

Se agregan pruebas unitarias, un contrato estático, integración PostgreSQL de concurrencia/renovación/notificación y un E2E del panel. No se almacenan tarjetas ni se implementan cobros. El job no reintenta automáticamente errores SMTP: la recuperación debe hacerse mediante una operación explícita posterior, que deberá definirse antes de automatizar reintentos.
