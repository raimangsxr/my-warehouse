# Proposal

## Why

Los flujos de lote, foto y stock presentan obstáculos graves en móvil: el editor del borrador queda bloqueado tras reprocesar, «Subir desde galería» abre la cámara y fijar cantidades grandes exige cientos de pulsaciones. Además, la búsqueda dentro de cajas no cumple la expectativa creada por Inicio y falta una forma de destacar un dato breve del artículo sobre su foto.

El traslado de cajas entre almacenes, planteado inicialmente junto a estas mejoras, se separa en el change `transfer-box-between-warehouses` para entregar estas correcciones sin depender de él.

## What Changes

- Mantener desplazable y cerrable el editor móvil de un borrador durante el reprocesado por título, con sus campos bloqueados hasta que termine; el reprocesado continúa si se cierra el editor.
- Separar «Hacer foto» de «Elegir de galería» en la captura de lotes y en la foto del alta individual de artículo.
- Permitir introducir directamente una cantidad entera en borradores normales (1–9999) y el stock de artículos normales (0–9999) desde todos los controles de stock, de la misma forma, además de −/+. El ajuste directo usa el stock observado al abrir la edición, admite reintentos idempotentes incluso si no cambia el valor y se puede encolar ante pérdida de conexión con el mismo identificador de comando. Si el stock cambió entretanto, muestra el valor vigente y exige una nueva confirmación en lugar de pisarlo.
- Añadir una nota destacada opcional al artículo (máx. 40 caracteres, una línea), editable y buscable como cualquier otro dato del artículo, y mostrarla sobre la parte inferior central de la foto en tarjetas, vista rápida y detalle, y como etiqueta resaltada junto al nombre en las filas de lista.
- Igualar la búsqueda de artículos dentro de cajas a la de Inicio: términos repartidos en nombre y descripción, alias, etiquetas, nota y ruta, sin distinguir tildes ni mayúsculas, con el mismo orden de relevancia.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `ai-and-intake`: editor de lote durante reprocesado, cámara y galería separadas en lotes y en foto individual, cantidad directa de borrador normal.
- `boxes-and-items`: edición directa de stock normal y nota destacada.
- `search-and-qr`: búsqueda contextual de caja con el patrón de Inicio; la nota destacada pasa a ser un campo buscable.
- `offline-and-sync`: la cola offline admite el ajuste directo de stock con valor esperado.

## Impact

Frontend Angular de lotes, foto de artículo, cajas, tarjetas, filas, vista rápida y detalle; contratos FastAPI/TypeScript de stock, artículo y borradores; modelo y migración PostgreSQL (columna nullable); documento de búsqueda; cola offline y conflictos; exportación/importación, sync y actividad. Sin impacto en producción más allá del despliegue normal. Los recorridos afectados se comprueban en escritorio 1440×900, móvil 390×844 y móvil compacto 320×640, con ratón, teclado y tacto.
