# Design

## Context

The motivation is in proposal.md. This change builds on `redesign-ui-foundation` (tokens, primitives, confirm dialog, e2e) and on `ItemActionsService` and the item rows from `redesign-inventory-and-items`. The functions to preserve are in the Boxes, Box detail, Batches list, Batch detail and Scan sections of `../redesign-ui-foundation/parity-inventory.md`.

Relevant backend facts (unchanged by this change):

- Draft statuses: `uploaded`, `processing`, `ready`, `review`, `rejected`, `error`, `committed`.
- `commit_batch` commits only `ready` drafts. `include_review` is accepted but does not widen the candidate set.
- `updateDraft` can set `status: ready`.
- `startBatch(retryErrors)` reprocesses errors.
- Box `resolveByIdentifier` returns 403, 404 or 409.

## Goals / Non-Goals

**Goals:**

- Prototype parity for Cajas, Lote and Escanear on desktop and mobile.
- Split `item-intake-batch` (1,888 lines, with methods called from templates) into `OnPush` components with computed signals.
- Make the save outcome visible before saving.

**Non-Goals:**

- Changing commit semantics or the AI pipeline.
- Drag-and-drop box moves (the spec requires a non-drag path, which is kept).
- Server-side recent scans.

## Decisions

1. **Explorer layout over the existing routes.**
   - `/app/boxes` and `/app/boxes/:id` render one `BoxesExplorerComponent`:
     - ≥1024 px: tree on the left and detail on the right;
     - smaller: the detail only, with breadcrumbs and a «Todas las cajas» drill-up.
   - The tree keeps today's data: the recursive counts and auto-expand of levels 0–1 from `boxService.tree()`.
   - The selected box comes from the route, so deep links and QR navigation still land on the right box.
   - `boxes` and `boxes/:id` are a single route (a URL matcher), so the explorer keeps its tree, filter and folds when a box is selected. The tree is a plain list of links, with `aria-current` on the selected box and `aria-expanded` on each fold button.
   - «Nueva caja» stays on the explorer header with its parent select.
   - Rename becomes an inline field in the detail header. Move becomes a dialog with the same parent select, excluding the box itself and its descendants.
   - Papelera keeps the inbound protection and the force retry, now through `ConfirmDialogService`.
2. **Box items with description.**
   - The detail lists `listRecursiveItems(q)` results with the inventory row component, which now shows the description line («Sin descripción» when empty) and a «where» label: «Directamente aquí» or the sub-box name.
   - The Cards/Lista toggle keeps `box_detail_view_mode`.
3. **Removed entry and its replacement.**
   - The box header drops «Añadir por foto». «Añadir artículo» opens `items/new?boxId=` (unlocked, as today). The form's «Rellenar con una foto» (inventory change) keeps `boxId` and `lockBox`, so the single-photo flow with box context stays reachable.
   - «Nuevo lote en esta caja» opens `batches?boxId&lockBox=1`, as today.
4. **Local QR.**
   - `BoxLabelPrintService` renders the QR as an inline SVG with a small encoder dependency, `qrcode-generator` (MIT, no dependencies, bundled typings, no runtime network). It was chosen over `qrcode`, which pulls in several dependencies and Node-oriented code for the same output.
   - The content is what the current external QR encodes, the box `qr_token` (not a URL), so already printed labels and new labels resolve identically through Escanear.
   - The print popup and the print-and-close behaviour are kept.
5. **Batch review model.** Computed signals derive four values from the drafts:
   - UI state:
     - `uploaded` and `processing` → «Procesando»;
     - `ready` → «Listo»;
     - `review` → «Revisar»;
     - `error` → «Sin identificar»;
     - `committed` → «Guardado».
   - `rejected` is shown under «Sin identificar» with its reason.
   - `pending`: everything except `committed` and `rejected`.
   - `ready`: the `ready` count.
   - `saveMode`: `none` if `ready === 0`; `complete` if `ready === pending`; otherwise `partial`.

   The button colours use the success and warning tokens. Partial mode uses dark ink on amber to keep the contrast at least 4.5:1. The commit call stays `commitBatch({})`. The result toast reports created, skipped and errors, as today.
6. **One AI notice.**
   - When at least one draft has an error whose message matches the AI-unavailable or AI-failure family, show one banner with the count and «Reprocesar N fotos» (`startBatch(retryErrors=true)`). Administradores also get «Configurar IA» (`/app/settings#ia`).
   - Per-draft error text stays in the editor, so nothing is hidden.
7. **Editor.**
   - An aside on desktop; a bottom sheet on mobile, with drag-to-close from the inventory directive.
   - All current fields and actions are kept: quantity 1–9999; name; description; tags; aliases; Guardar cambios; Reprocesar IA por foto; Reprocesar IA por título; Marcar como listo; Eliminar (through the confirm dialog).
   - «Marcar como listo» is offered for `review` drafts as well as `error` drafts. Both use the existing `updateDraft{status: ready}` and require a name.
   - The auto-open priority, the edits that survive refresh, and the read-only states are kept. On mobile the priority only preselects the draft: the sheet opens when the person taps a card, so it does not cover the grid on arrival.
   - The editor's delete action reads «Eliminar del lote», so it is not confused with «Eliminar lote».
8. **Capture and upload unchanged in behaviour.**
   - The camera overlay (Capturar, Repetir, Aceptar y siguiente, Subir desde galería), the fallback picker and the sequential in-memory upload queue with «Reintentar fallos» move into `BatchCaptureComponent` with the same logic.
   - The 5 s polling stays, paused while the tab is hidden.
   - One correction found in the local round trip: the backend only starts the worker on upload when the warehouse has an AI key. Without one, photos stayed `uploaded` for good (shown as «Nuevo» before, and as «Procesando» now), and the AI-unavailable error the single notice relies on never appeared. When the review sees `uploaded` drafts, the batch is not `processing` and no upload is in flight, it calls the existing `startBatch(retryErrors=false)` once, silently. With a key this is a no-op («Procesamiento ya activo.»); without one the drafts reach `error` with «No hay API key de IA configurada para procesar el lote.», as the «Fallo de IA en intake» scenario expects. No API or data change.
   - The queue keeps uploading the remaining photos after one fails (it used to stop), so «Reintentar fallos» only resends the failed ones.
   - Leaving the batch cancels the queue, as before. Late answers for a batch that was left are not applied and do not restart polling.
9. **Scan.**
   - The camera viewport with a frame overlay; torch where `MediaStreamTrack` supports it; camera switch.
   - `BarcodeDetector` polling every 700 ms, as today. Manual entry with the same mapped errors.
   - On success, the result card is shown instead of navigating immediately. Deep-link tokens (`/app/scan/:qrToken`, `?token=`) still navigate directly to the box, which keeps the deep-link scenario.
   - Recent scans live in localStorage `mw_recent_scans:<warehouseId>`: the last 5, holding box id, name, code and time. They are cleared on logout together with the other per-user keys.

## Risks / Trade-offs

- [The result card adds a tap compared with today's direct navigation] → It enables «Nuevo lote aquí» and confirms which box was found. Printed QR links still go straight to the box.
- [Error-message matching for the single AI notice is heuristic] → The banner is additive. Drafts keep their own error, and unmatched errors still show in their cards and editor.
- [A new dependency for QR] → Small, pinned and MIT-licensed. It removes a privacy leak of QR tokens to a third party.
- [Splitting the batch component risks regressions in a complex flow] → The parity journeys for batch detail (capture, upload retry, edit, reprocess, mark ready, commit, delete) land in the foundation's suite before this refactor.

## Migration Plan

1. A frontend minor release. No data migration. Already printed QR labels keep working.
2. Rollback: redeploy the previous frontend image. Recent scans are a local cache and can be discarded.
