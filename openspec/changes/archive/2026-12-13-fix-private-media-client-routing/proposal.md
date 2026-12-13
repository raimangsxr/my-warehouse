# Proposal

## Why

En la interfaz de inventario las fotos se solicitan por `/media/...` y el servidor responde `404 Not Found`; la ruta privada disponible es `/api/private-media/...`. El código fuente del cliente ya contiene una traducción a esa ruta, pero la sesión real observada sigue emitiendo solicitudes antiguas, por lo que hace falta comprobar el comportamiento del bundle publicado y su compatibilidad con el backend.

## What Changes

- Garantizar que las vistas de artículos traduzcan las URLs históricas de media del propio warehouse a solicitudes autenticadas de `/api/private-media/...` y muestren la imagen recibida.
- Mantener las URLs de catálogos externos en su origen original.
- Añadir regresiones que cubran las vistas de inventario y comprueben que el bundle de producción usa la ruta privada, sin solicitudes de binarios por `/media`.
- Verificar que la versión de cliente publicada y los manifiestos de despliegue identifican una combinación compatible de frontend y backend.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `boxes-and-items`: precisar que las fotos históricas del warehouse se cargan desde el cliente mediante la ruta autenticada privada.
- `runtime-and-release`: exigir compatibilidad entre el bundle frontend publicado y la ruta privada del backend.

## Impact

Cliente Angular de media privada y sus vistas de artículo, pruebas frontend, validación del bundle de producción y referencias de imágenes Kubernetes. No se migran las URLs ni los archivos almacenados y no se cambia el contrato de autorización del backend.
