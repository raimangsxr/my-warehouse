# Proposal

## Why

El change `add-medication-boxes` obliga a registrar caducidad y contenido por caja física y, por ello, limita el intake por lotes a cajas normales. Para incorporar varios medicamentos por foto sin perder esos datos, el lote necesita una revisión por caja física antes de guardar cada borrador.

## What Changes

- Permitir iniciar y confirmar lotes de intake con destino a una caja de medicamentos, una vez implementado `add-medication-boxes`.
- En cada borrador de medicamento, recoger una fila por caja física con caducidad `MM/AAAA` y contenido `mucho` o `poco`. La cantidad coincide con el número de filas; el borrador no está listo para guardar mientras falte un dato obligatorio.
- Conservar el comportamiento de un artículo nuevo por borrador y la confirmación parcial: solo se guardan borradores listos. Cada artículo resultante agrupa las cajas físicas registradas para él en la caja de medicamentos elegida.
- Al guardar, crear artículo, cajas físicas, movimiento de stock, actividad y eventos de sincronización de forma coherente y sin duplicaciones por reintento.
- Tras guardar un borrador de medicamento, dirigir los cambios de stock y contenido a la ficha del artículo; impedir que el ajuste numérico del borrador eluda la selección de una caja física.
- Conservar el flujo actual de lotes destinados a cajas normales.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `ai-and-intake`: revisión, validación y confirmación de borradores de medicamentos con datos por caja física; habilitar ese destino cuando el flujo adaptado esté disponible.

## Impact

Depende de `add-medication-boxes` y se implementará después. Afecta a contratos y persistencia de `IntakeDraft`, revisión de lotes en Angular, confirmación en FastAPI, stock y sincronización. No cambia la captura ni la confirmación de lotes normales. No deduplica automáticamente borradores con el mismo nombre ni añade cajas físicas a artículos existentes: cada borrador mantiene la semántica actual de crear un artículo nuevo.
