# Proposal

## Why

Home and the item form are where people spend most of their time, and they are the weakest screens today:

- On mobile no item is visible on the first screen, and 23 items take about 5,400 px of scrolling.
- Actions are icon-only, and stock uses a box icon.
- Batch actions hide in a collapsible panel.
- The tag cloud is mixed with the filters.
- The item form shows the internal media URL as a text field, has no photo preview, offers «Restaurar» on an item that is not deleted, and silently pre-selects the first box.

The owner approved the prototype for these screens (https://claude.ai/artifact/ECdb1gBmQsaVXwzeHVPLGW, boards «Inicio e inventario», «Móvil · Inicio» and «Móvil · Detalle de artículo»), including the mobile gestures. This change depends on `redesign-ui-foundation`.

## What Changes

- **Home on desktop:**
  - one row of filters (Todos, Favoritos, Sin stock, Con foto) and a separate row with the weighted tag cloud (`#tag` and count, one active tag, «Quitar etiqueta»);
  - a result count with units and boxes;
  - a card grid with a large photo, name, box path, a labelled stock stepper (− n +) and a favourite star;
  - the Cards/Lista preference kept.
- **Item detail panel:** activating a card opens a side panel on desktop, or a full-screen detail on mobile. It shows photo, name, description, breadcrumbs, stock stepper, tags, aliases and location, with the actions Editar, Mover and Papelera. Its «Últimos movimientos» block arrives with `redesign-history-admin-and-access`, which adds the per-item activity filter. The current hover/tap photo preview is kept.
- **Selection mode:** a «Seleccionar» button on desktop, or a long press on mobile, enters it. A dark contextual bar offers Mover, Favorito, Quitar favorito and Papelera. Sending to trash shows an undo toast. This replaces the collapsible «Acciones por lote» panel with the same actions.
- **Mobile Home:**
  - compact rows (photo, name, path, stepper) so items appear on the first screen;
  - filter chips that wrap, with «Etiquetas» opening the cloud in a bottom sheet;
  - a floating «Añadir» button opening a sheet: Lote de fotos, Artículo a mano, Caja nueva.
- **Mobile gestures**, each with a visible button alternative:
  - swipe a row left to reveal Mover and Papelera;
  - swipe right to toggle favourite;
  - long press to start selection;
  - pull down at the top to sync;
  - swipe the item detail right to go back to the list;
  - drag a bottom sheet down to close it.
- **The sync indicator replaces «Enviar pendientes»:** Home stops showing its own button. The foundation's indicator offers the same action.
- **Item form:**
  - a photo preview with Subir/Cambiar/Quitar instead of the raw URL field, with an external URL still accepted under «Usar una URL»;
  - «Rellenar con una foto» runs the existing add-by-photo flow from inside the form;
  - tags and aliases as chip inputs;
  - an explicit destination box: no silent default; the context box when coming from a box;
  - «Restaurar» only for deleted items.
- **Stock stepper for every member:** fixes the list quirk where Contribuidores had no «−».
- No API change. No function is removed. The parity inventory sections Home, Shared item components, Item form and Add by photo are ticked.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `boxes-and-items`:
  - item detail panel with actions;
  - selection mode with a contextual bar and undo;
  - explicit destination box and photo handling in the item form;
  - stock adjustment available to every member in every view.
- `search-and-qr`: The tag cloud gets its own row with counts and a single active tag, and opens as a sheet on mobile.
- `pwa-and-mobile-ux`:
  - mobile list rows with the documented swipe, long-press, pull-to-sync and swipe-back gestures;
  - accessible alternatives for each gesture;
  - native vertical scrolling preserved.

## Impact

- Frontend:
  - `home/home.component.ts`: rewritten into smaller components (filters, tag cloud, results, selection bar, detail panel).
  - `items/item-card.component.ts`, `items/item-list.component.ts`, `items/item-detail-preview.component.ts`.
  - `items/item-form.component.ts`, `items/item-photo-capture.component.ts` (now entered from the form).
  - A new gesture directive (pointer events, axis lock, deferred capture), the mobile Home row, and the add sheet.
- The e2e journeys of the foundation change are extended, never reduced.
- A frontend minor version bump.
