# Proposal

## Why

AUD-005: el ajuste de stock confirma el movimiento antes de registrar changelog y actividad. Un fallo posterior deja stock cambiado sin los registros que permiten sincronizar y auditar la operación.

## What Changes

- Confirmar movimiento, changelog y actividad en una sola transacción.
- Reconocer duplicados del mismo `command_id` sin ocultar otros errores de integridad.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `boxes-and-items`: garantizar consistencia observable del ajuste de stock.

## Impact

`backend/app/api/v1/endpoints/items.py`, servicios de actividad/changelog y tests de stock. Sin cambio de endpoint ni del payload normal.

## Out of Scope

No se cambia el modelo de cálculo de stock ni se reescriben movimientos históricos.
