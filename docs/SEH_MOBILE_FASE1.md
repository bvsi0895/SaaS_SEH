# SEH Mobile — Fase 1

## Alcance

La app Expo de `mobile/` consume el backend operativo existente. El bundle de pruebas usa la URL pública configurada mediante `EXPO_PUBLIC_API_URL`:

```text
https://seh-demo.creativewebsite.com.ar/api
```

No se guardan tokens, claves privadas, archivos de firma ni credenciales en el repositorio. Los tokens de acceso y refresh se almacenan en `expo-secure-store`.

## Seguridad de sesión y multiempresa

- Sólo se aceptan sesiones con al menos un `ContextoAutorizado` operativo.
- Una identidad global `ADMIN_SAAS` no puede entrar a las pantallas operativas móviles.
- Cada solicitud autenticada incluye `X-Organizacion-Empresa-Id` con el contexto seleccionado; el backend vuelve a resolver y autorizar ese contexto.
- Al cambiar de contexto se limpia la caché de React Query.
- Los refresh concurrentes se coordinan en una única promesa y una sesión invalidada limpia el almacenamiento seguro y el estado de navegación.
- El backend sigue siendo la autoridad para permisos, empresa, consultora y establecimientos.

## Capacidades de Fase 1

- Login, refresh, logout y selector de contexto.
- Checklists e inspecciones: selección de establecimiento, avance de ítems, observaciones y finalización.
- Hallazgos: alta, nivel de riesgo, GPS y fotografía JPG/PNG/WEBP de hasta 5 MiB.
- Visitas/actividades técnicas: listado, alta para técnicos, inicio y fin con ubicación o excepción documentada, cancelación y referencias de evidencias autorizadas.

Las evidencias de actividades técnicas se registran como referencias internas porque el backend actual no expone una carga de archivos para ese recurso. La carga fotográfica disponible en esta fase es la de hallazgos (`POST /hallazgos/:id/fotos`).

## APK de pruebas

`mobile/eas.json` define el perfil `preview` como APK de distribución interna. Para generar la APK desde un entorno autorizado:

```bash
cd mobile
npx eas login
pnpm run build:preview:android
```

EAS gestiona la firma del build fuera del repositorio. No se debe subir un keystore ni una clave de firma.

## Whisper

Se localizó el prototipo independiente existente `whisper-rn-poc` en el workspace de validación de noviembre de 2026. Incluye `NativeRNWhisper`, transcripción en tiempo real y un `App.tsx` de prueba. Queda identificado para una fase posterior; esta PR no copia el motor, no añade modelos ni activa audio en producción.

## Validación

```bash
pnpm --filter seh-mobile typecheck
pnpm --filter seh-mobile test:contracts
pnpm --filter seh-mobile lint
```

La compilación Android requiere el entorno EAS/Android autorizado y no debe ejecutarse contra InterServer ni modificar el VPS.
