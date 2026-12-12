# Design

## Context

Home y el detalle de caja ya reciben la foto del artículo en sus vistas de tarjetas y lista. Ambas páginas gestionan una vista emergente de foto, su posición, hover, fijación con clic y apertura modal en dispositivos táctiles. Los eventos de teclado Enter/Espacio y cierre con Escape también existen. `Item` ya contiene los datos de la vista rápida y `BoxItem` lo extiende; véanse `proposal.md` y `specs/boxes-and-items/spec.md`.

## Goals / Non-Goals

**Goals:**

- Mostrar los mismos datos del artículo en las vistas de Home y de caja.
- Conservar la presentación de fotos privadas y los gestos de apertura y cierre existentes.
- Mantener el panel legible con textos y listas largos, sin salir del viewport.

**Non-Goals:**

- Crear una ruta de detalle, consultar nuevos endpoints o cambiar la edición del artículo.
- Mostrar IDs, warehouse ID, versión o fechas técnicas.
- Cambiar los filtros, el inventario o los datos persistidos.

## Decisions

1. **Enriquecer la vista previa existente.** Home y detalle de caja ya tienen los datos del artículo en memoria y la interacción de foto que pide el change. El panel usará ese objeto, evitando navegación, solicitudes adicionales y estados de carga. Una página de detalle independiente obligaría a salir del inventario y duplicaría datos que ya están cargados.

2. **Compartir el contenido del panel.** Crear un componente presentacional de detalle de foto reutilizable desde Home y detalle de caja. Cada página seguirá gestionando el artículo activo, la posición y el ciclo de vida del panel; el componente compartido mostrará foto, campos útiles y el control modal de cierre. Esto evita que las dos vistas diverjan en los campos.

3. **Mantener los eventos y el control de media actuales.** El hover de escritorio, el clic que fija la vista, el tap que abre el modal en móvil/tablet, la activación por Enter/Espacio y el cierre por Escape seguirán usando las rutas de eventos existentes. La foto se renderizará con `PrivateMediaDirective`, sin introducir una URL de media nueva ni solicitarla desde un endpoint diferente.

4. **Mostrar solo valores útiles disponibles.** El panel mostrará nombre, descripción, ubicación física, stock actual —incluido cero—, ruta de caja, todas las etiquetas y alias disponibles, y el estado de favorito del miembro. Descripción, ubicación, etiquetas y alias vacíos no ocuparán espacio; no se mostrarán metadatos técnicos.

## Risks / Trade-offs

- [Riesgo] Una lista larga de etiquetas o alias puede hacer crecer el panel más allá de la pantalla → limitar su altura al viewport y permitir desplazamiento dentro del contenido.
- [Riesgo] Una nueva vista de foto podría dejar de respetar la entrega privada existente → conservar `PrivateMediaDirective` y la URL ya proporcionada por el artículo.

## Migration Plan

No se requieren migraciones ni cambios de API. La actualización del frontend puede revertirse restaurando la vista previa anterior.
