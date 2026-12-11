# Proposal

## Why

AUD-002 y AUD-003: el cliente encola stock y favoritos para Contribuidores, pero el push exige Administrador; además cualquier error HTTP se presenta como desconexión y como guardado pendiente.

## What Changes

- Permitir a Contribuidores enviar sus comandos offline de stock y favoritos en warehouses donde mantienen membresía.
- Ofrecer a Contribuidores una acción manual de envío de cola en una vista accesible a su rol.
- Mantener reservadas al Administrador las resoluciones de conflicto y operaciones de sincronización privilegiadas.
- Encolar y aplicar optimismo solo ante fallo de conectividad; mostrar rechazos HTTP sin modificar la vista como si hubieran tenido éxito.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `offline-and-sync`: completar el contrato de autorización y clasificación de fallos de la cola limitada.

## Impact

`backend/app/api/v1/endpoints/sync.py`, vistas Home y detalle de caja, servicio de sync y tests backend/frontend. La API sigue usando `/api/sync/push` y `/api/sync/pull`.

## Out of Scope

No se amplía la cola offline a otros comandos ni se concede a Contribuidores resolución de conflictos.
