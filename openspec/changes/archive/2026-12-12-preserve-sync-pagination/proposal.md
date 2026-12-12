# Proposal

## Why

AUD-004: `pull` limita la respuesta a 500 cambios y devuelve como cursor el máximo global. Al persistirlo, el cliente salta los cambios no entregados, con pérdida permanente de continuidad incremental.

## What Changes

- Devolver un cursor que represente solo cambios efectivamente entregados y señalar si quedan páginas.
- Hacer que el cliente drene las páginas sin saltos y conserve el último cursor seguro ante interrupciones.
- Mantener el parámetro `since_seq` y el campo `last_seq` para compatibilidad; añadir `has_more` a la respuesta.
- Esperar en pull a las transacciones que hayan insertado eventos sin confirmar antes de calcular el cursor, incluso si los commits se producen fuera de orden.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `offline-and-sync`: paginación incremental sin omisiones.

## Impact

`backend/app/api/v1/endpoints/sync.py`, `backend/app/schemas/sync.py`, `backend/app/services/sync_log.py`, `frontend/src/app/services/sync.service.ts` y tests de integración. No cambia la semántica de resolución de conflictos.

## Out of Scope

No se introducen nuevos tipos de comando ni sync automática al reconectar.
