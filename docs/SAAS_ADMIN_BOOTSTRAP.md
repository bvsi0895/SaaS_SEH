# Alta segura del Administrador SaaS principal

## Diseño

Un Administrador SaaS es una identidad global con `Usuario.empresaId = NULL`,
rol `ADMIN_SAAS` y una autorización explícita activa en `administradores_saas`.
No se crea una empresa ficticia, membresía de organización ni acceso operativo.

El JWT global contiene `empresaId: null` y no contiene contexto de tenant.
`SaasAdminGuard` exige simultáneamente rol global, empresa nula, usuario activo y
autorización SaaS activa. Los endpoints protegidos por `JwtAuthGuard` rechazan
esa identidad salvo las operaciones de identidad explícitamente marcadas:
`/auth/me`, `/auth/contextos` y `/auth/logout`. Por eso un administrador SaaS
no hereda permisos de empresas ni puede usar el flujo operativo multi-tenant.

## Migración

Aplicar las migraciones normales del backend. La migración
`20261216090000_add_global_saas_admin_identity` agrega `ADMIN_SAAS` al enum
`Rol` y permite `usuarios.empresaId` nulo; no modifica cuentas existentes.

## Aprovisionamiento inicial

Ejecutar únicamente en el servidor, con acceso directo a la base de datos y
fuera del proceso HTTP. La contraseña nunca se pasa como argumento ni se
guarda en el repositorio:

```bash
SAAS_ADMIN_PROVISIONING=true \
SAAS_ADMIN_PASSWORD='una-contraseña-generada-de-al-menos-16-caracteres' \
pnpm --filter seh-backend saas-admin:provision --email jconti@creativewebsite.com.ar
```

`SAAS_ADMIN_PASSWORD` debe tener al menos 16 caracteres. El CLI se niega a
convertir una cuenta operativa existente. Si la autorización global fue
revocada y se verificó que la identidad no tiene membresías, se puede reactivar
de forma explícita agregando `--reactivate`; esto también rota la contraseña,
limpia el refresh token e incrementa `tokenVersion`.

## Revocación

Un administrador SaaS activo puede revocar una autorización con:

```http
PATCH /api/saas/admin/administradores/{usuarioId}/revocacion
Authorization: Bearer <token-global>
```

La operación marca `administradores_saas.activo = false`, incrementa
`Usuario.tokenVersion` y elimina el refresh token dentro de una transacción.
Los access tokens dejan de ser aceptados por `JwtStrategy` y los refresh tokens
quedan invalidados.

## Cuenta inicial prevista

`jconti@creativewebsite.com.ar` se aprovisiona sólo ejecutando el CLI en el
entorno autorizado. No se incorpora ningún secreto ni contraseña fija.
