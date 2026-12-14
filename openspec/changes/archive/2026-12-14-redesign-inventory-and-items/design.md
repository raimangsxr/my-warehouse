# Design

## Context

The motivation is in proposal.md. This change builds on `redesign-ui-foundation`: tokens, primitives, shell, sync pill, confirm and undo services, e2e suite. The functions to preserve are in the Home, Shared item components, Item form and Add by photo sections of `../redesign-ui-foundation/parity-inventory.md`.

Current code:

- `home.component.ts` has 1,491 lines and duplicates its offline `enqueueCommand` logic with `box-detail`.
- `item-card` has a 12 px / 500 ms touch guard.
- The item API already supports `with_photo`, favourite, `stock/adjust`, `batch` and `restore`.

## Goals / Non-Goals

**Goals:**

- Match the prototype boards for Home (desktop and mobile) and the item detail.
- Split Home into focused `OnPush` components.
- Put the offline-aware item actions in one place.
- Gestures that never break vertical scrolling or button clicks.

**Non-Goals:**

- Box screens, batches and scan (`redesign-boxes-intake-and-scan`).
- Activity-backed «Últimos movimientos» (`redesign-history-admin-and-access`).
- New search semantics.
- Infinite scroll or pagination changes.

## Decisions

1. **One `ItemActionsService` for item mutations.**
   - It wraps favourite, `stock ±1`, move, trash, restore and batch.
   - The offline rule stays as it is: only status-0 failures queue favourite or stock commands, with an optimistic update. HTTP errors roll back and show the error.
   - Home, the detail panel, mobile rows and, later, Box detail all use it. This removes the duplicated `enqueueCommand` code without changing its behaviour. Existing unit tests move with it.
2. **Home split.** The pieces are:
   - `HomeFiltersComponent`: filter chips, with «Con foto» mapped to `with_photo`;
   - `TagCloudComponent`: the weight decides the size (13–17 px) and the emphasis;
   - `ItemResultsComponent`: cards, list or mobile rows;
   - `SelectionBarComponent`;
   - `ItemDetailPanelComponent`.

   The state stays in Home as signals: `q`, filter, tag, view mode, selection and open item. `q` still comes from the URL, as wired in the foundation, with the 300 ms debounce. `home_view_mode` keeps its localStorage key and values, so preferences survive the update.
3. **The detail is a panel, not a route, on desktop.**
   - The panel is an `aside` next to the grid, so the list keeps its scroll and filters. Esc closes it, and focus returns to the card.
   - On mobile it is the route `/app/items/:id/view`, which allows deep links and native back, with a swipe-right back gesture.
   - The existing hover/tap photo preview (`item-detail-preview`) stays on the card photo, so its spec scenarios still hold. Card activation opens the panel.
   - Alternative rejected: replacing the preview with the panel. That would drop the specified hover behaviour.
4. **Selection mode replaces the collapsible panel.**
   - «Seleccionar» (or a long press) sets `selecting`. The dark bar shows the count and Mover (a box picker dialog with the same «N{level} path» options), Favorito, Quitar favorito and Papelera.
   - Papelera now uses an undo toast instead of `confirm()`, because trash is reversible: «Deshacer» calls `restore` for each id. Permanent deletion does not exist, so no confirmation is needed.
5. **The gesture directive (`mwSwipe`).**
   - Pointer events with `touch-action: pan-y`.
   - The axis is decided after 10 px.
   - Pointer capture is taken only once the horizontal axis is decided, which keeps button clicks intact.
   - A gesture suppresses the next click for 350 ms; this replaces the 12 px / 500 ms guard with the same intent.
   - Thresholds: reveal 70 px, which opens to 152 px; favourite 80 px; long press 500 ms with no axis; pull 60 px, only when the scroll container is at the top; swipe-back 100 px; sheet close 80 px.
   - It is disabled when `prefers-reduced-motion` asks for no motion, in which case it still works but without the follow-the-finger animation.
   - Every gesture has a button alternative (spec).
6. **Add sheet and FAB.**
   - The «Añadir» button (header on desktop, FAB on mobile) offers Lote de fotos (`/app/batches`), Artículo a mano (`/app/items/new`) and Caja nueva (`/app/items/new?type=box`).
   - «Añadir por foto» leaves the shell toolbar. It is reachable from the item form as «Rellenar con una foto» (decision 7), so the function stays.
7. **Item form.**
   - The photo field becomes a preview tile with Subir (the existing upload endpoint and photo validation: type and ≤10 MB), Cambiar, Quitar and «Usar una URL» (still the text field, collapsed).
   - «Rellenar con una foto» navigates to `items/from-photo`, keeping `boxId` and `lockBox`. The flow already returns to the form with `history.state`.
   - The box field starts empty unless `boxId` is present; the locked-box behaviour is unchanged.
   - «Restaurar» is shown only when `deleted_at` is set.
   - Tags and aliases use a chip input but still submit the same string arrays.
8. **Remove the «Enviar pendientes» button.** The foundation's sync pill already provides the same push-then-reload for every role. Its e2e journey moves to the pill.

## Risks / Trade-offs

- [The empty default box adds one step for people used to the first box] → Explicitly requested (B9). Coming from a box still pre-fills it, and the box picker searches.
- [Gestures on desktop trackpads] → Only `pointerType` touch or pen enables swipe, so a mouse drag does nothing.
- [Undo instead of a confirmation for trash] → Trash is reversible, and the toast stays for 6 s, or until dismissed, with a visible «Deshacer».
- [Mobile detail route `/app/items/:id/view` versus the existing `/app/items/:id` edit route] → The new path is a child segment. The edit route is unchanged, so old links still open the form.

## Migration Plan

1. Ship behind no flag, as a frontend minor release. Preferences and IndexedDB data are unchanged.
2. Rollback: redeploy the previous frontend image.
