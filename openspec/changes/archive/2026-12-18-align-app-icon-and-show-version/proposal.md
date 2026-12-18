# Proposal

## Why

La marca del shell autenticado usa ahora un SVG distinto del icono que identifica la PWA, aunque el favicon y la PWA ya comparten sus assets. Además, la versión cargada se consulta en Perfil, pero no está a la vista durante el trabajo habitual; mostrarla junto a la marca ayuda a identificar rápidamente qué build está usando cada persona.

## What Changes

- Alinear la marca del shell autenticado con el icono regular definido para la PWA.
- Mostrar de forma discreta y persistente en el shell la versión de frontend que está ejecutándose, también en layouts compactos.
- Conservar la versión del código actualmente cargado cuando se detecte una actualización pendiente; mostrar la nueva versión solo cuando se aplique.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `app-navigation`: la marca del shell autenticado coincide con la identidad visual regular de la PWA en los layouts disponibles.
- `runtime-and-release`: la versión frontend activa también está visible en el shell autenticado, junto a la marca de la aplicación.

## Impact

- Frontend Angular: shell autenticado y pruebas de componente asociadas.
- Assets PWA existentes en `frontend/src/public/icons/`; no se prevé modificar el manifiesto ni regenerar iconos.
- `PwaService.currentVersionLabel`, que ya representa la versión actualmente cargada y distingue una actualización detectada aún no aplicada.
- Sin cambios en API, datos, dependencias o despliegue.
