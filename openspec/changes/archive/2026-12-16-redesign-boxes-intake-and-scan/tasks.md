# Tasks

## 1. Boxes explorer

- [x] 1.1 Build `BoxesExplorerComponent` for `/app/boxes` and `/app/boxes/:id`: tree with recursive counts, inbound badge, code and level 0–1 auto-expand; detail with breadcrumbs. Two panes at ≥1024 px; detail only with drill-up on smaller screens. Verify the explorer and nested-box scenarios, and QR deep links landing on the right box, in e2e.
- [x] 1.2 Add the labelled actions (Añadir artículo, Nuevo lote en esta caja, Imprimir etiqueta QR, Mover dialog excluding the box and its descendants, inline Renombrar, Papelera with inbound protection and a force retry through the confirm dialog), keep «Nueva caja» with its parent select, and remove «Añadir por foto» from the box. Verify the box-actions scenario and every Boxes and Box detail parity bullet in e2e.
- [x] 1.3 Show the subtree items with the description line («Sin descripción»), the «where» label and stock through the inventory row, keeping the in-box search and `box_detail_view_mode`. Verify the description scenario and the view preference.
- [x] 1.4 Generate the QR label locally with `qrcode-generator` (SVG), encoding the same content as today (the box `qr_token`). Verify with a unit test that the encoded content matches the current one, and with e2e that printing makes no request outside the app origin.

## 2. Batch review

- [x] 2.1 Split `item-intake-batch` into `BatchReviewComponent` (computed UI states, counts, `saveMode`), `BatchCaptureComponent` (camera overlay, gallery, sequential upload queue with retries) and `DraftEditorComponent` (aside on desktop, sheet on mobile), keeping 5 s polling, paused while hidden. Verify with unit tests for the status mapping and `saveMode` (none, partial, complete, including `rejected` and `committed`).
- [x] 2.2 Implement the steps header, the status filter chips with counts, the draft grid and the single AI banner («Reprocesar N fotos» → `startBatch(retryErrors=true)`, plus «Configurar IA» for admins). Verify the grouped-review and single-notice scenarios in e2e.
- [x] 2.3 Implement the editor with every current field and action, «Marcar como listo» for `review` and `error` drafts (name required), and delete through the confirm dialog. Verify the manual-completion scenario and the Batch detail parity bullets in e2e.
- [x] 2.4 Implement the contextual save bar: green complete, amber partial (dark ink, hint that attention drafts stay), grey disabled; commit via `commitBatch({})` with the result toast. Verify the four guarded-save scenarios in e2e, plus a contrast check on the amber state.
- [x] 2.5 Restyle the batch list (name or «Lote sin nombre», box, status, age, counts, Abrir, Eliminar disabled while processing, refresh, `?batchId` and `?boxId&lockBox` handling). Verify the existing `ai-and-intake` title and navigation scenarios still pass.

## 3. Scan

- [x] 3.1 Rebuild Escanear: framed viewport, torch where supported, camera switch, manual entry with the mapped 403, 404 and 409 errors, and the result card with «Abrir caja» and «Nuevo lote aquí». Keep deep-link tokens navigating directly and warehouse switching. Verify the result, other-warehouse and not-found scenarios and the deep-link scenario in e2e.
- [x] 3.2 Store recent scans in `mw_recent_scans:<warehouseId>` (last 5) and clear them on logout. Verify both recent-scan scenarios with unit and e2e tests.

## 4. Integration verification

- [x] 4.1 Tick the Boxes, Box detail, Batches list, Batch detail and Scan sections of `parity-inventory.md` against the e2e journeys. Bump the frontend minor version, then run the unit suite, the build, the e2e suite (all profiles, no overflow at 320 px), `openspec validate --all --strict` and `git diff --check`. Do one manual batch round trip against the local stack with AI unconfigured and then configured, and review the diff.
  - Verification note: the round trip ran against the local backend with AI unconfigured. Photos were started automatically and reached the single «La IA no está configurada» notice; one was completed by hand, saved partially into the box, and its label printed as a local SVG. The AI-configured path was verified only with the mock API in e2e (uploads processed to «Listo»), because no real AI key was used.

## Workflow follow-up

- Release through the existing process after approval; this change does not publish or deploy.
- Archive this change once verified.
