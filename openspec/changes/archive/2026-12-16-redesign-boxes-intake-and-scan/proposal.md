# Proposal

## Why

Boxes, batches and scanning are the main way the owner adds stock, because they always use batches rather than single photos. Today:

- The box tree and box detail are separate pages with icon-only actions.
- The items inside a box do not show their description.
- The batch review is a 4-column kanban that repeats the same AI error on every card.
- The single «Guardar procesados» icon gives no hint of how much will be saved.
- The scan page is a bare camera toggle.

The approved prototype (https://claude.ai/artifact/ECdb1gBmQsaVXwzeHVPLGW, boards «Cajas», «Lote (revisar)», «Escanear» and their mobile versions) defines the new flow. This change depends on `redesign-ui-foundation` and reuses `ItemActionsService` from `redesign-inventory-and-items`.

## What Changes

- **Cajas explorer:**
  - Desktop: a compact tree (expand/collapse, recursive counts, inbound badge, code) next to the selected box's detail. Mobile: the box detail with breadcrumbs and drill-down.
  - The detail shows breadcrumbs, labelled actions, sub-box tiles, and the items of the whole subtree, each with its **description** («Sin descripción» when empty) and the sub-box it is in.
  - Labelled actions: Añadir artículo, Nuevo lote en esta caja, Imprimir etiqueta QR, Mover, Renombrar, Papelera.
  - Search inside the box and the Cards/Lista preference are kept.
- **«Añadir por foto» / «Foto con IA» removed from boxes**, as the owner requested: batches cover that use. Single-photo creation is still reachable from the item form («Rellenar con una foto», in the inventory change), with the box context kept.
- **QR labels generated locally:** the label shows the box name, short code and QR without sending the QR token to the external `api.qrserver.com`.
- **Batch review as a guided flow:**
  - Capturar › Revisar › Guardar steps.
  - **One** AI banner instead of a per-card error, offering «Reprocesar N fotos» and, for admins, «Configurar IA».
  - Status filter chips (Todos, Procesando, Listos, Revisar, Sin identificar, Guardados) over a draft grid, with an editor panel (an editor sheet on mobile).
  - Every current action is kept: capture overlay, gallery upload, upload queue with retries, quantity, name/description/tags/aliases, reprocess by photo or title, mark as processed, delete draft, delete batch, 5 s refresh.
- **Contextual batch save:**
  - **Green** «Guardar los N artículos en {caja}» when every pending draft is ready.
  - **Amber** «Guardar R de M (parcial)», with the hint that the drafts needing attention stay in the batch, when some are ready and others are not.
  - **Grey** and disabled when nothing is ready.
  - Saving keeps today's semantics: only ready drafts are committed.
- **Escanear:**
  - a camera viewport with a frame, torch and camera switch;
  - manual code entry;
  - a «Caja encontrada» result card with «Abrir caja» and «Nuevo lote aquí»;
  - a list of recently scanned boxes kept on the device.
  - Deep links (`/app/scan/:qrToken`, `?token=`) and warehouse switching are unchanged.
- No API change. Every function in the parity inventory sections Boxes, Box detail, Batches list, Batch detail and Scan is kept.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `boxes-and-items`:
  - box navigation becomes an explorer with the description of each contained item and labelled box actions;
  - box labels are generated without third-party services.
- `ai-and-intake`: batch review groups drafts by status with one AI notice, and the save action shows whether it will be complete, partial or unavailable.
- `search-and-qr`: scanning shows the identified box with direct actions and keeps a list of recent scans on the device.

## Impact

- Frontend:
  - `boxes/boxes.component.ts` and `boxes/box-detail.component.ts`, merged into an explorer layout. Routes `/app/boxes` and `/app/boxes/:id` are kept.
  - `services/box-label-print.service.ts`.
  - `items/intake-batches.component.ts`, `items/item-intake-batch.component.ts` (1,888 lines, split up).
  - `scan/scan.component.ts`.
- New frontend dependency: a small QR encoder (e.g. `qrcode`).
- The e2e journeys are extended. A frontend minor version bump.
