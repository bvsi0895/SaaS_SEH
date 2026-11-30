# Guía de integración móvil futura

1. Seleccionar el contexto empresarial autorizado y no persistir un `organizacionId` elegido por el usuario fuera del token/contexto.
2. Generar una `idempotencyKey` estable por visita en el dispositivo.
3. Enviar `POST /api/actividades-tecnicas` con el establecimiento y tipo. No enviar horas de inicio o fin.
4. Cuando el técnico comience, enviar `POST /api/actividades-tecnicas/:id/iniciar` con el snapshot GPS o una excepción documentada.
5. Reintentar el mismo inicio de forma segura; el backend no permite una segunda transición desde `EN_CURSO`.
6. Enviar `POST /api/actividades-tecnicas/:id/finalizar` al cerrar la visita. El servidor asigna la hora de cierre.
7. Subir evidencias mediante el mecanismo autenticado de archivos y registrar luego sólo la referencia interna con `POST /evidencias`.

La cola offline, la sincronización y la resolución de conflictos se implementarán en una etapa posterior. El diseño actual no habilita tracking en segundo plano.


