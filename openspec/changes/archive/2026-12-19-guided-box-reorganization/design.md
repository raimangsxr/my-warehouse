# Design

## Context

See proposal.md and the `box-content-organization` delta. `Item` stores `box_id` and `version`; `Box` stores hierarchy, `kind`, `is_inbound`, `short_code`, `qr_token` and `version`. `update_item` and the `batch` action move items after validating warehouse and box kind (`_ensure_item_move_keeps_box_kind`), increment `version`, record `item.moved` activity and append to the change log. Authorization uses `require_warehouse_membership` and `require_warehouse_administrator`. The PWA offline queue only accepts stock and favourites (`offline-and-sync`). Desktop uses a sidebar; mobile uses a bottom navigation with Cajas. The QR scanner (`search-and-qr`) already resolves tokens, links and short codes.

## Goals / Non-Goals

**Goals:** a single shared plan per warehouse that survives reloads and device changes; grouped, idempotent confirmations that reuse movement invariants; explicit handling of concurrent edits; reversible last step.

**Non-Goals:** affinity suggestions (change `suggest-related-item-reorganization`), capacity modelling, moving subboxes, moving medication items, offline execution, multi-step undo, changing `Item.physical_location` (change `remove-item-physical-location`).

## Decisions

1. **Plan model.** Tables `reorganization_plans` (warehouse, status `active|completed|cancelled`, created_by, closed_by, timestamps, `version`) and `reorganization_steps` (plan, item, source box, destination box, status `pending|done|skipped|excluded|conflict|resolved`, item version at planning, `confirmation_id`, `group_seq` of the confirmation that applied it). A partial unique index on `(warehouse_id) WHERE status = 'active'` enforces one active plan per warehouse in PostgreSQL; SQLite tests use the same expression index. Groups are derived from `(source, destination)` of pending steps rather than stored, so changing a destination regroups automatically. Alternative: stored groups, rejected because editing would need regroup bookkeeping.

2. **Administrator only.** Every plan endpoint depends on `require_warehouse_administrator`, so role or membership loss is enforced per request. Plan, step or box ids from another warehouse resolve as 404. The frontend hides actions based on the active membership role, but the server is authoritative.

3. **Division in one transaction.** `POST /warehouses/{id}/reorganization/divisions` validates the source box (normal, active, same warehouse, no active plan), creates a sibling normal box (`parent_box_id` of the source, `is_inbound = false`, new `qr_token`/`short_code`) with box creation activity and change log, and creates the plan with one pending step per selected direct item. Items not directly in the source box, or medication items, are rejected with 400. The client sends a client-generated `request_id`; repeating it returns the same plan, avoiding duplicate boxes on retry.

4. **Group confirmation.** `POST .../plans/{plan_id}/confirmations` receives `confirmation_id` and the step ids marked. In one transaction it locks the plan row, then the steps and items (`SELECT ... FOR UPDATE`, ordered by id to avoid deadlocks), checks that each item is active, still in the step's source box with the planned version, and that the destination is a valid normal, active, non-inbound box. Valid steps reuse the same move routine as `update_item` (extracted into a shared service so activity `item.moved`, version increment and change log stay identical); invalid ones become `conflict` with the current state. The result is stored by `confirmation_id`; a repeated id returns it without changes. Existing `batch` move is not reused because it has no per-step idempotency or conflict reporting.

5. **Uncertain network.** The client generates `confirmation_id` before sending. On a network failure (not an HTTP error) it shows «Por comprobar» and queries `GET .../confirmations/{confirmation_id}`; only a 404 there allows a retry with the same id. Nothing is placed in the offline queue.

6. **Ordering.** Groups are ordered by source box, then by destination, chaining a group whose source is the previous destination to avoid reopening boxes; ties are broken by box path and id for stability. Because a division only moves out of one box, cycles appear only after manual destination edits; then the UI shows a staging note.

7. **Undo.** `POST .../plans/{plan_id}/undo` takes the latest applied `confirmation_id` and an `undo_id`. Items still in the destination with the version written by that confirmation return to their source using the same move routine; others become conflicts. Steps return to `pending`. Only the last applied confirmation can be undone, one level at a time.

8. **Conflict resolution.** `PATCH` on a step sets `skipped`, a new destination (back to `pending`, version refreshed to the current item version and source set to its current box) or `resolved` (accept current location). Destination validation equals decision 4.

9. **QR verification.** The guide opens the existing scanner component in a verification mode that compares the resolved box id with the group destination locally after the normal lookup. It never confirms by itself.

10. **UI.** Cajas shows «Organizar» and the «Organización en curso» card to Administrators in desktop and mobile. Review and guide live at a dedicated route. Desktop: two columns, current group card and plan summary. Mobile: one column, group card with origin → destination, item checklist, «Escanear destino» and «Confirmar traslado» in a sticky action area above the bottom navigation; at 320×640 the actions stay in the scroll flow if the sticky area would hide content. Focus moves to the next group after confirming and results are announced with a live region. No drag dependency.

11. **Privacy.** Plan responses are authenticated, warehouse-scoped and not cached by the service worker; photos use the existing private media URLs.

## Risks / Trade-offs

- [A long-running active plan blocks a new one] → the card is always visible to Administrators with «Cancelar»; cancelling keeps confirmed moves.
- [Concurrent edits by Contributors during a plan] → version/origin checks turn them into conflicts, never silent overwrites.
- [Undo after other changes] → only the last confirmation, with per-item version checks.
- [Large divisions] → group confirmation is one transaction; limit a division to 200 items to bound lock time.
- [SQLite vs PostgreSQL locking differences] → concurrency tests run against PostgreSQL via `TEST_POSTGRES_URL`.

## Migration Plan

Add a reversible Alembic migration with both tables, foreign keys and the partial unique index. Deploy backend before exposing the frontend route. No existing rows are rewritten. Rollback hides the UI, then drops the tables; item positions and activity remain authoritative.
