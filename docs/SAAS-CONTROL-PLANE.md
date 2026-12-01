# Núcleo de administración SaaS

PR35 agrega el plano comercial sin cambiar el rol operativo de `Usuario` ni utilizar `OWNER` como superadministrador.

## Modelo

- `PlanSaaS`: catálogo de planes y límites de usuarios y empresas.
- `SuscripcionSaaS`: una suscripción por consultora, estado, período y vencimientos de demo.
- `AuditoriaSuscripcionSaaS`: historial inmutable de transiciones comerciales y actor.
- `AdministradorSaaS`: autorización central explícita para el propietario de SEH. La provisión de esta relación es una operación controlada del propietario y no se expone públicamente.

La migración crea `LEGACY_COMPAT`, `DEMO_15_DIAS` y `PROFESIONAL`. Cada organización existente recibe una suscripción activa `LEGACY_COMPAT` con un ID determinista; no se modifican inspecciones, usuarios, empresas ni referencias históricas.

## API para el futuro panel

Todas las rutas administrativas requieren JWT y una fila activa en `administradores_saas`:

- `GET /api/saas/admin/planes`
- `GET /api/saas/admin/organizaciones`
- `GET /api/saas/admin/organizaciones/:id`
- `GET /api/saas/admin/organizaciones/:id/auditoria`
- `POST /api/saas/admin/organizaciones/:id/prueba` — demo configurable; por defecto 15 días mediante `SAAS_TRIAL_DAYS`.
- `POST /api/saas/admin/organizaciones/:id/activar`
- `POST /api/saas/admin/organizaciones/:id/suspender`
- `POST /api/saas/admin/organizaciones/:id/cancelar`

Para la cuenta activa, aun cuando sus operaciones estén bloqueadas por vencimiento o suspensión:

- `GET /api/saas/cuenta/estado`

El panel podrá usar este contrato para listar consultoras, mostrar estado efectivo, plan, consumo actual, límites y auditoría; pagos, checkout, registro público y alta automática quedan fuera de PR35.

## Límites y vencimientos

Las altas de miembros y empresas se validan dentro de la misma transacción que crea la relación. Antes del conteo se toma un `pg_advisory_xact_lock` por organización, evitando que solicitudes concurrentes superen el cupo. Las operaciones de una suscripción `SUSPENDIDA`, `VENCIDA` o `CANCELADA` se rechazan; el endpoint de estado permanece disponible para regularización.

## Panel web y provisión del administrador central

El panel web se encuentra en `/saas-admin`. La navegación sólo muestra el acceso después de que el endpoint protegido confirme la autorización; la protección real sigue estando en `SaasAdminGuard` y en la fila activa de `administradores_saas`. Un usuario operativo que fuerce la URL recibe 403 y no obtiene datos del panel.

El panel consume exclusivamente los endpoints de esta página. Los indicadores se calculan sobre el listado real de organizaciones y los consumos/límites se muestran tal como los entrega la API. El filtrado y paginado son de presentación, porque el contrato actual devuelve el listado completo. Las acciones sensibles exigen motivo y confirmación; cada cambio queda en `AuditoriaSuscripcionSaaS` dentro de la misma transacción que actualiza la suscripción.

La provisión inicial debe realizarse fuera de la aplicación pública, con revisión de identidad y acceso administrativo a la base de datos. No se reutilizan `OWNER`, `ADMIN_ORGANIZACION` ni ningún rol de empresa, no se crean credenciales nuevas y no se guardan contraseñas en el frontend.

Procedimiento reproducible y auditable:

1. Crear o identificar previamente un usuario normal mediante el procedimiento interno de alta, confirmar su identidad, correo y que `usuarios.activo = true`. Nunca usar un usuario demo ni una contraseña fija.
2. En una consola de mantenimiento con `DATABASE_URL` de la instancia correcta, ejecutar una transacción parametrizada equivalente a:

   ```sql
   BEGIN;
   SELECT id FROM usuarios
   WHERE lower(email) = lower(:email) AND activo = true
   FOR UPDATE;

   INSERT INTO administradores_saas (id, "usuarioId", activo, "creadoEn", "actualizadoEn")
   VALUES (gen_random_uuid(), :usuario_id, true, now(), now())
   ON CONFLICT ("usuarioId") DO UPDATE
     SET activo = true, "actualizadoEn" = now();
   COMMIT;
   ```

3. Verificar con una consulta de sólo lectura que la fila pertenece al usuario esperado y que `activo = true`; registrar quién aprobó y cuándo. Revocar acceso poniendo `activo = false`, sin borrar el historial ni modificar roles operativos.
4. Iniciar sesión con el usuario aprobado y comprobar `GET /api/saas/admin/planes` (200) y con un usuario operativo (403). No publicar el correo de administración ni los tokens en documentación, código o variables del frontend.

