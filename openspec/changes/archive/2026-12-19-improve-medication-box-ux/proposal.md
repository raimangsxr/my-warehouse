# Proposal

## Why

La gestión de medicamentos funciona, pero su interfaz reutiliza el modelo de unidades de los artículos normales y no muestra lo importante: la caducidad no aparece en los listados, retirar una caja exige varios pasos sin preselección, la fecha se introduce de tres formas distintas y el contenido `mucho`/`poco` queda oculto en desplegables. Revisar el botiquín de un vistazo y operar desde el móvil resulta lento e incoherente.

## What Changes

- Mostrar en tarjetas, filas y vista de lista de cada medicamento con stock una insignia con su caducidad próxima y un estado: caducado, caduca este mes, caduca el mes que viene o vigente. Se usa la misma clasificación mensual que los avisos por correo. Los medicamentos con stock cero no muestran fecha.
- Mantener el stepper `− N +` en tarjetas, filas y vista de lista. En el detalle de un medicamento, sustituir el stepper por la sección «Cajas físicas» como control principal: cabecera con el recuento y la acción «Añadir caja», y en cada caja su caducidad con estado, el contenido y la acción «Retirar».
- Rediseñar la retirada desde `−1`: el diálogo se abre al momento con un estado de carga, presenta las cajas disponibles como opciones únicas con caducidad, estado y contenido, y preselecciona la que caduca antes, de modo que basta con confirmar. El orden y las etiquetas «Caja N» se mantienen.
- Unificar la entrada de caducidad en un único campo `MM/AAAA` con máscara. Inserta la barra automáticamente tras el mes, abre el teclado numérico en móvil, acepta solo años desde el anterior hasta diez años después del actual y avisa sin bloquear cuando la fecha ya ha pasado. Se usa en el diálogo de alta, en el formulario de artículo y en el editor de borradores de lote.
- Presentar el contenido como un control segmentado `Mucho | Poco` con un icono de nivel, en el diálogo de alta, el formulario, el editor de lote y cada caja del detalle. En el detalle, el control muestra en la propia fila que está guardando o que hubo un error, y restaura el valor si el guardado falla.
- Añadir recorridos Playwright de medicamentos en escritorio, móvil y móvil compacto, y ampliar la API simulada con las operaciones de cajas físicas.

No cambian la API, el modelo de datos, los avisos por correo ni el stepper de los artículos normales. Ordenar o filtrar por caducidad queda fuera de alcance.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `boxes-and-items`: visibilidad de la caducidad próxima en listados, retirada con preselección, control principal de cajas físicas en el detalle, entrada `MM/AAAA` con máscara y rango, y control segmentado de contenido.
- `ai-and-intake`: las cajas físicas de un borrador de medicamento usan la misma entrada `MM/AAAA` y el mismo control de contenido.

## Impact

Solo frontend. Afecta a `inventory/item-card`, `item-row`, `item-list`, `item-detail-panel`, `item-detail-page`, `inventory/medication-box-dialog`, `services/medication-box-actions.service`, `items/item-form`, `batches/draft-editor` y a componentes nuevos de `ui/` (campo de caducidad, control segmentado de contenido y estado de caducidad). Afecta también a `e2e/support/mock-api.ts` y `e2e/journeys/`. Los contratos FastAPI/TypeScript no cambian. Las acciones de medicamento siguen requiriendo red y no entran en la cola offline.
