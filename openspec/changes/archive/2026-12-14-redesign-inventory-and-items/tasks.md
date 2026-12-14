# Tasks

## 1. Shared item actions

- [x] 1.1 Create `ItemActionsService` (favourite, stock ±1, move, trash, restore, batch) with the offline rule (status 0 queues with an optimistic update; HTTP errors roll back and show the error), and switch Home and Box detail to it. Verify that the moved and new unit tests cover queueing, rollback and success, and that Box detail's e2e journey still passes.

## 2. Home desktop

- [x] 2.1 Build `HomeFiltersComponent` (Todos, Favoritos, Sin stock, Con foto → `with_photo`) and `TagCloudComponent` (separate row, count, single active tag, «Quitar etiqueta»). Verify the `search-and-qr` scenarios with unit and e2e tests.
- [x] 2.2 Rebuild the results: card grid with photo, name, path, labelled stepper and star; list view kept under `home_view_mode`; count with units and boxes; empty state. Keep the hover/tap photo preview. Verify the preference, the `Vista rápida` scenarios and the stock-for-every-member scenario for a Contribuidor in list view.
- [x] 2.3 Add `ItemDetailPanelComponent` (photo, description, breadcrumbs, stepper, tags, aliases, location; Editar, Mover, Papelera; Esc and focus return). Verify the desktop detail scenarios in e2e.
- [x] 2.4 Replace «Acciones por lote» with selection mode and the contextual bar (Mover with the box picker, Favorito, Quitar favorito, Papelera with undo). Verify the selection, exit and undo scenarios in e2e.
- [x] 2.5 Remove the «Enviar pendientes» button and move its e2e journey to the shell sync pill. Verify that the queued stock change is sent from the pill.

## 3. Home mobile and gestures

- [x] 3.1 Implement the `mwSwipe` directive (axis lock at 10 px, deferred pointer capture, 350 ms click suppression, touch and pen only, reduced-motion handling). Verify with unit tests for the axis decision, click suppression and mouse ignore.
- [x] 3.2 Build the mobile rows and wire the gestures: reveal Mover and Papelera, swipe-right favourite, long-press selection, pull-to-sync at the top. Use wrapping chips and an «Etiquetas» bottom sheet. Verify the gesture, pull and alternative-without-gestures scenarios in mobile e2e, plus no overflow at 320 px.
- [x] 3.3 Add the mobile detail route `/app/items/:id/view` with swipe-right back that keeps filters and scroll position, and sheet drag-to-close. Verify the swipe-back and sheet scenarios in e2e.
- [x] 3.4 Add the «Añadir» header button and the mobile FAB with the sheet (Lote de fotos, Artículo a mano, Caja nueva), and remove «Añadir por foto» from the shell toolbar. Verify that each option reaches its existing route in e2e.

## 4. Item form

- [x] 4.1 Replace the URL field with the photo tile (Subir with the existing validation, Cambiar, Quitar, «Usar una URL») and add «Rellenar con una foto», which keeps `boxId` and `lockBox`. Verify the photo scenarios, the add-by-photo round trip and the existing upload error messages in e2e.
- [x] 4.2 Make the box empty by default unless `boxId` is set, block saving without a box, show «Restaurar» only when `deleted_at` is set, and switch tags and aliases to chip inputs that submit the same arrays. Verify the destination-box and restore scenarios with unit and e2e tests.

## 5. Integration verification

- [x] 5.1 Tick the Home, Shared item components, Item form and Add by photo sections of `parity-inventory.md` against the e2e journeys. Bump the frontend minor version, then run the unit suite, the build, the e2e suite (all profiles), `openspec validate --all --strict` and `git diff --check`. Do a manual pass on a real phone or a touch emulator against the local stack, and review the diff.

## Workflow follow-up

- Release through the existing process after approval; this change does not publish or deploy.
- Archive this change once verified.
