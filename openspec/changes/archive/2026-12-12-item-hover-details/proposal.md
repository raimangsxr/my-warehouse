# Proposal

## Why

La vista previa actual amplía la foto, pero no permite consultar de un vistazo los datos útiles del artículo. Mostrar esos datos junto a la imagen permitirá identificar artículos desde el inventario sin abrir el formulario de edición.

## What Changes

- Enriquecer la vista previa de la foto en tarjetas y filas para mostrar los datos útiles del artículo.
- En escritorio, mostrar el detalle al pasar el puntero sobre la foto; en móvil y tablet, abrirlo al tocarla.
- Mantener la activación por teclado y las formas existentes de cerrar o fijar la vista previa.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `boxes-and-items`: añadir el comportamiento de consulta rápida de los datos del artículo junto a su foto.

## Impact

- Frontend Angular: las vistas de artículos de Home y detalle de caja, incluidos sus modos de tarjetas y lista, y sus vistas previas de foto.
- Datos mostrados: nombre, descripción, ubicación física, stock, ruta de caja, etiquetas, alias y estado de favorito del usuario, además de la foto. Se omiten valores ausentes y metadatos técnicos.
- No se requieren cambios en API, base de datos ni dependencias.
