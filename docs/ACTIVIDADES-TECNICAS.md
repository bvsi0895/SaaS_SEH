# Actividades técnicas

El módulo `actividades-tecnicas` registra visitas laborales presenciales que pueden existir sin checklist. Cada registro pertenece al contexto autenticado de una consultora y una empresa cliente:

`organizacionId` + `organizacionEmpresaId` + `empresaId` + `establecimientoId` + `tecnicoId`.

El frontend nunca envía libremente la consultora ni la empresa. El `JwtAuthGuard` resuelve esos valores desde el contexto activo y el servicio vuelve a validar la relación, el establecimiento y el acceso del técnico.

## API

- `POST /api/actividades-tecnicas`: programa una actividad en estado `PROGRAMADA`.
- `GET /api/actividades-tecnicas`: lista actividades del contexto activo; los técnicos sólo reciben las propias y sus establecimientos autorizados.
- `GET /api/actividades-tecnicas/:id`: consulta una actividad sin permitir enumerar otra consultora.
- `POST /api/actividades-tecnicas/:id/iniciar`: cambia a `EN_CURSO` y asigna `inicio` con el reloj del servidor.
- `POST /api/actividades-tecnicas/:id/finalizar`: cambia a `FINALIZADA` y asigna `fin` con el reloj del servidor.
- `POST /api/actividades-tecnicas/:id/cancelar`: cancela una actividad no finalizada.
- `POST /api/actividades-tecnicas/:id/evidencias`: registra una referencia interna previamente emitida por el mecanismo de carga autorizado. Se rechazan URLs externas, `data:` y rutas con traversal.

Los tipos soportados son `INSPECCION`, `CAPACITACION`, `INVESTIGACION_ACCIDENTE`, `SEGUIMIENTO`, `SIMULACRO`, `RELEVAMIENTO`, `REUNION` y `OTRA`.

## Tiempo, solapamiento e inspecciones

No existe un campo de horas declaradas ni una duración editable. El sistema sólo persiste `inicio` y `fin` del servidor, por lo que una actividad puede cruzar la medianoche. Una actividad puede referenciar una inspección del mismo contexto, pero no altera sus fechas, estado, respuestas ni evidencias.

Las actividades programadas pueden superponerse. Al iniciar, se serializan los inicios por técnico y se rechaza que un mismo técnico tenga dos actividades `EN_CURSO`; dos técnicos distintos pueden trabajar simultáneamente.

El campo `idempotencyKey` es opcional y único por consultora. Permite que una futura sincronización móvil reintente una creación sin duplicarla. `fuenteRegistro`, `version` y la clave quedan preparados para sincronización offline; la cola y la resolución de conflictos no forman parte de esta etapa.

## Ubicación

No se realiza seguimiento permanente. Como máximo se guarda un snapshot al iniciar y otro al finalizar. Cada snapshot conserva coordenadas opcionales, precisión informada, origen, estado de verificación y una excepción textual cuando el GPS no está disponible. La ausencia de GPS no bloquea una visita si el técnico documenta la excepción; una coordenada no se considera prueba concluyente de permanencia.

## Permisos

- `TECNICO`: crea y administra sus actividades en establecimientos asignados.
- `SUPERVISOR` y `ADMIN_EMPRESA`: pueden crear en nombre de un técnico autorizado y administrar actividades del contexto activo.
- Un técnico de otra consultora, aun cuando ambas atiendan la misma empresa, no puede consultar ni crear actividades del contexto ajeno.

La autorización del técnico se resuelve por `AccesoEmpresa` y `AccesoEstablecimiento`. El campo legacy `Usuario.empresaId` no puede revocar un acceso organizacional vigente a otra empresa cliente.

Los filtros de establecimiento se intersectan con el ámbito autorizado: pedir un establecimiento no asignado devuelve una lista vacía y nunca amplía la consulta. Las transiciones de cierre y cancelación son condicionales en la base; si finalización y cancelación compiten, sólo una puede modificar el estado terminal.

La aplicación móvil no se modifica en esta etapa. Deberá conservar la clave idempotente local, enviar primero la creación y luego las transiciones de inicio/cierre, y solicitar ubicación sólo mientras la actividad esté activa.


