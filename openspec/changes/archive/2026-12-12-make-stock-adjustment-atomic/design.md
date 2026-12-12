# Design

## Context

Ver proposal.md. `adjust_stock` hace dos commits; el primero persiste el movimiento y el segundo changelog/actividad. `StockMovement` tiene constraint único `(item_id, command_id)`.

## Goals / Non-Goals

**Goals:** un solo límite transaccional y deduplicación fiable ante concurrencia.

**Non-Goals:** cambiar la estructura del movimiento o el cálculo del stock.

## Decisions

1. Añadir movimiento, changelog y actividad en la misma transacción; confirmar una sola vez. Alternativa: compensar fallos del segundo commit borrando el movimiento; es vulnerable a nuevos fallos y observación intermedia.
2. Comprobar duplicado por constraint único y, ante colisión, hacer rollback y devolver estado actual solo si el `(item_id, command_id)` existe. Otros `IntegrityError` se propagan. Alternativa: ignorar cualquier `IntegrityError`, como hoy; oculta fallos reales.
3. Probar con inyección de fallo en flush/commit y, cuando sea viable, concurrencia en PostgreSQL de prueba; SQLite solo valida parte del comportamiento de bloqueo.

## Risks / Trade-offs

- [El changelog usa otra función con flush/commit interno] → revisar sus límites de transacción antes de adaptar el endpoint y verificar con fallo inyectado.
