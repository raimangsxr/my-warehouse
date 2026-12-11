# Proposal

## Why

El backend acepta `merge`, aunque la interfaz solo ofrece `keep_server` y `keep_client` y el comportamiento para `merge` no está definido ni probado. Un cliente puede recibir éxito al resolver un conflicto con un payload vacío sin aplicar los cambios que esperaba. Antes de retirar este valor debe comprobarse si algún consumidor externo depende de él.

## What Changes

- **BREAKING:** restringir `POST /api/sync/resolve` a `keep_server` y `keep_client`; una petición con `resolution: "merge"` debe responder HTTP 422 sin modificar la entidad ni cerrar el conflicto.
- Eliminar `merge` del enum de resolución del backend y del tipo aceptado por `SyncService`; la UI ya presenta únicamente las dos opciones válidas.
- Añadir pruebas API para el rechazo 422 y la ausencia de efectos, y conservar pruebas de regresión para el comportamiento actual de `keep_server` y `keep_client`.
- Antes de autorizar la eliminación, revisar consumidores en el repositorio y en despliegues/telemetría disponibles, y registrar evidencia. Si aparece un consumidor externo que envía `merge`, detener la retirada y acordar una migración o deprecación antes de implementar.
- Documentar el impacto: los clientes que todavía envíen `merge` pasarán de una aceptación ambigua a HTTP 422. No se requiere migración de datos.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `offline-and-sync`: añadir únicamente el contrato HTTP de rechazo para `merge`. Esta capacidad ya está definida por el delta activo `migrate-legacy-sdd-baseline`; este change no repetirá los requisitos existentes sobre `keep_server` y `keep_client` ni el comportamiento de la UI.

## Impact

- Backend: `backend/app/schemas/sync.py` y el contrato generado para `/api/sync/resolve`.
- Frontend: tipo de `SyncService.resolveConflict` en `frontend/src/app/services/sync.service.ts`.
- Tests: resolución de conflictos backend y contrato del servicio frontend.
- Compatibilidad: cambio observable para cualquier consumidor externo que envíe `merge`; la comprobación de uso externo es una condición de autorización previa, no una tarea posterior al cambio.
- Sin cambios en persistencia, payloads de conflicto ni reglas de las dos resoluciones admitidas.
