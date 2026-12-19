# Proposal

## Why

El campo de ubicación física del artículo no se usa en la práctica: la ubicación útil es la caja y su ruta, junto con la ubicación de la propia caja. Mantenerlo duplica información que se desactualiza al mover artículos (especialmente con la reorganización guiada) y añade ruido al formulario, al detalle y a la búsqueda.

## What Changes

- **BREAKING** Eliminar `physical_location` de los artículos: columna de base de datos, schemas FastAPI y tipos TypeScript de alta, edición y respuesta, sync, exportación e índice de búsqueda. Los valores existentes se **descartan**.
- Quitar el campo del formulario de artículo, la vista rápida y el panel de detalle.
- La búsqueda de artículos deja de coincidir por ubicación del artículo; se conservan título, descripción, alias, tags y ruta de caja.
- Compatibilidad: las peticiones de clientes antiguos y las exportaciones previas que incluyan `physical_location` en un artículo se aceptan y el campo se ignora. Las exportaciones nuevas ya no lo incluyen.
- La ubicación física de las **cajas** no cambia.

## Capabilities

### New Capabilities

- Ninguna.

### Modified Capabilities

- `boxes-and-items`: la vista rápida y el panel de detalle del artículo dejan de mostrar ubicación física.
- `search-and-qr`: la búsqueda y su benchmark de rendimiento dejan de incluir la ubicación del artículo.

## Impact

- Backend: migración que elimina `items.physical_location` (downgrade la recrea vacía), `Item`, `build_search_document` y recálculo de `search_document`, `items.py`, `boxes.py`, `sync.py`, `transfer.py`, `intake.py`, `warehouses.py` y sus schemas.
- Frontend: `item-form`, `item-detail-panel`, `item-detail-preview`, `item.service`, `box.service`, mocks e2e y fixtures. Se conservan las etiquetas de `activity-model` y `conflicts` para mostrar el historial y conflictos antiguos que nombran el campo.
- Datos: pérdida irreversible de los valores existentes de ubicación de artículos, aceptada por el propietario. El downgrade no los recupera.
- Impacto visible en escritorio y móvil: el campo desaparece del formulario y del detalle en ambos; requiere regresión e2e en los tres tamaños.
