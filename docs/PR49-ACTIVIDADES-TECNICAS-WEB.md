# PR49 — Visitas y actividades técnicas en la web

La vista `/actividades` consume el endpoint autenticado `actividades-tecnicas`
existente para
programar visitas, asignar técnicos autorizados, filtrar el historial y consultar
los registros creados desde web o celular.

## Seguridad y contexto

- La empresa seleccionada en la barra y en el filtro de la vista es un contexto
  autorizado; el cliente envía `X-Organizacion-Empresa-Id` y el backend vuelve a
  resolver la pertenencia.
- Técnicos, establecimientos y actividades se cargan sólo desde el contexto
  activo. El backend limita a los técnicos a sus propias actividades y a sus
  establecimientos asignados.
- Al cambiar de empresa se limpian los filtros de establecimiento, técnico,
  estado, tipo y fechas antes de consultar el nuevo contexto.
- Las fechas `Desde` y `Hasta` son fechas calendario operativas. Se convierten
  a límites UTC usando `America/Argentina/Buenos_Aires`, evitando que el huso
  horario del navegador desplace el día solicitado.
- El `JwtAuthGuard` aplica `SaasCommercialService.assertOperationalAccess`, por
  lo que una cuenta sin suscripción operativa no puede consultar ni modificar
  actividades aunque navegue directamente a la ruta.
- Los horarios de inicio y finalización siguen siendo del servidor. La web debe
  enviar coordenadas GPS o una excepción documentada; no se inventan horarios ni
  ubicaciones en el navegador.

## Sincronización móvil

La lista muestra `fuenteRegistro` (`WEB`, `MOVIL`, `MOVIL_OFFLINE` o `API`) y
consulta el mismo endpoint que la app móvil. La clave de contexto y el filtro de
empresa impiden que los registros de otra empresa o consultora aparezcan en la
vista.

Este PR se rebasa directamente sobre `feature/demo-online`; no incorpora los
commits ni los módulos de PR48.
