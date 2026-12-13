# Proposal

## Why

La release de GitHub ya determina la versión del frontend, del Service Worker y de las etiquetas de imagen, pero el backend no incorpora ni expone ese identificador durante su ejecución. Esto dificulta confirmar que el backend desplegado corresponde a la misma release que la interfaz.

## What Changes

- Propagar el tag de la release como versión de build del backend, además de conservar la propagación existente al bundle frontend y a `appData.version` del Service Worker.
- Exponer la versión ejecutada por el backend en un endpoint de diagnóstico sin autenticación, y añadir metadatos de versión a las imágenes publicadas.
- Comprobar en CI que bundle, Service Worker, backend e imágenes usan el mismo tag de release.
- Tratar `package.json`, su lockfile y `pyproject.toml` como metadatos del paquete/fallback local, no como fuente de la versión desplegada.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `runtime-and-release`: la versión de una release identifica tanto el frontend/Service Worker como el backend desplegado y se puede consultar en ejecución.

## Impact

- `.github/workflows/release-images.yml` y verificaciones asociadas al build de release.
- `backend/Dockerfile`, configuración y API de diagnóstico del backend.
- Pruebas de release del frontend y backend.
- Delta de `openspec/specs/runtime-and-release/spec.md`.
