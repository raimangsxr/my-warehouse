# Design

## Context

The motivation is in proposal.md. This change builds on `redesign-ui-foundation` (shell, tokens, confirm and undo, relative time, e2e). It adds the «Últimos movimientos» block to the item detail from `redesign-inventory-and-items`, and uses the neutral recovery contract of `secure-password-reset-delivery`. The functions to preserve are in the Auth, Warehouses, Profile, Trash, Activity, Conflicts, Members and Settings sections of `../redesign-ui-foundation/parity-inventory.md`.

Backend today:

- `GET /warehouses/{id}/activity?limit` (1–200, default 50) returns `id`, `warehouse_id`, `actor_user_id`, `event_type`, `entity_type`, `entity_id`, `metadata` and `created_at`, newest first.
- `record_activity` adds an event to the caller's session, so it commits with the caller's transaction.
- Item `PATCH` records nothing. `stock.adjusted` stores only `delta`. Batch actions record one `items.batch.<action>` event with `count`.
- Items and boxes are soft-deleted (`deleted_at`) and can be read with `include_deleted`.
- Sync conflicts carry `entity_type` and `entity_id`.

## Goals / Non-Goals

**Goals:**

- Readable, filterable, paginated activity with names for people and entities, including deleted ones.
- Close the activity gaps for item edits and moves.
- Prototype parity for the history, admin and access screens.

**Non-Goals:**

- A per-item undo history.
- Who-deleted in the trash. There is no `deleted_by` column; adding one is a data-model change left for later, and the activity already records who deleted.
- An import dry-run API.
- Changing roles, permissions, SMTP or LLM semantics.

## Decisions

1. **Activity query (additive).**
   - New optional parameters:
     - `event_group`: one of `stock`, `create`, `move`, `edit`, `trash`, `batch`, `admin`. Each group maps to a fixed set of event types on the server.
     - `actor_user_id`.
     - `entity_id`.
     - `before`: an opaque cursor, the id of the last event shown. The server reads that event's `(created_at, id)` in the same query (scoped to the warehouse) and returns the events strictly after it in the ordering. Using the id avoids serialising timestamps, whose precision and format differ between PostgreSQL and SQLite, and needs no new response field. An unknown cursor answers 400.
   - Ordering becomes `created_at DESC, id DESC`, so the cursor is total and pages have no duplicates or gaps.
   - The `limit` rules are unchanged.
   - With no new parameters, the result is the same as today.
   - Alternative rejected: client-side filtering of the last 200 events. It misses older events and breaks the pagination scenario.
2. **Label resolution on the server.**
   - For each page, batch-load the actors (`users`, giving `display_name` or email) and the entities by type: items and boxes with `include_deleted`, batches (name or «Lote sin nombre»), and members (user).
   - Return `actor_display_name: str | None` and `entity_label: str | None`. When an entity was hard-removed, fall back to `metadata.name`, then to `None`; the UI then says «un artículo».
   - Members' emails are reserved to administrators, as in the overview and the member list: for other roles a user without `display_name` gets no actor label and invites get no entity label. Every lookup is scoped to the warehouse (`warehouse_id`), and warehouse-level entities (warehouse, SMTP, IA) share one read of the warehouse.
   - There are at most four extra `IN` queries per page, with no N+1.
   - The frontend TypeScript model gains both fields as optional.
3. **New activity events.**
   - In `PATCH /items/{id}`, inside the same transaction:
     - a box change records `item.moved` with `{from_box_id, from_box_name, to_box_id, to_box_name, name}`;
     - other changed fields record `item.updated` with `{name, fields: [...]}`, naming fields but not their values.
   - `stock.adjusted` adds `stock_after`, computed from the movements after the adjustment and inside the same transaction, so atomicity is preserved and duplicate `command_id` handling is unchanged.
   - Batch move keeps one aggregate event. Its metadata adds `target_box_id` and `target_box_name` (additive) so the sentence can read «Ana movió 4 artículos a Estantería A». Older batch events say «Ana movió 4 artículos».
   - Only fields whose value actually changes are named; a `PATCH` that sends the same values records nothing new.
4. **Sentences on the client.**
   - A pure `describeActivity(event)` function maps each `event_type` to a Spanish sentence, an icon, a link and a group, using `actor_display_name`, `entity_label` and metadata.
   - Unknown types fall back to «{persona} hizo un cambio» rather than showing the code.
   - It is unit-tested per type, and old events without `stock_after` are handled.
   - Day headers use the foundation's `es-ES` formatting: «Hoy», «Ayer», then `d 'de' MMMM`.
5. **Item detail «Últimos movimientos».** The detail panel calls activity with `entity_id` and `limit=5`, and links to `/app/activity?entity=`. It is hidden when there are no events.
6. **Trash.**
   - Two tabs fed by the existing `tree(includeDeleted)` and `list(includeDeleted)`.
   - The origin path is built from the box map, including deleted parents. «Borrado hace X» comes from `deleted_at`.
   - Multiple restore is sequential calls to the existing restore endpoints, with a progress indicator and a summary. Undo sends the restored ids back to trash through the existing delete endpoints.
   - The parent-deleted error hint is kept.
7. **Settings.**
   - One route with sections as tabs (`#correo`, `#ia`, `#sync`, `#copias`) instead of four stacked cards.
   - All current form models and calls are kept. Status dots come from the loaded settings: SMTP host and from address present; LLM key present; sync queue or conflicts non-zero.
   - The provider shown is the real one (Gemini), with its four models and «Restablecer orden».
   - Import opens `ConfirmDialogService` with the file name before calling the existing endpoint.
   - Saved secrets are not shown again. The SMTP password keeps its masked hint. The LLM response still carries `api_key_value`, but the client no longer puts it into the field: the section shows that a key is stored (`has_api_key`), an empty field keeps it, and show/hide applies only to a newly typed key. Removing `api_key_value` from the API is a contract change left out of this change.
8. **Conflicts.** The client resolves names with the existing item and box GET endpoints, cached per entity id and including deleted entities. The cards show the payload diff in words; the JSON is collapsed under «Detalles técnicos».
9. **Members and invitations.**
   - The invite form moves from Warehouses to Members, targeting the active warehouse with the same `createInvite` call and result panel (link, copy, delivery state).
   - Warehouses keeps open, default, delete and create.
   - The «Guardar rol» flow, the 409 last-admin message, the refresh of your own role, Retirar (confirm dialog, not offered for yourself) and the permissions table are kept.
10. **Access screens.**
    - Split layout on desktop: brand panel and form. Single column on mobile, with no horizontal scroll.
    - Headline «Sabe qué hay en cada caja sin abrirla», in the tú voice chosen by the owner.
    - Login keeps redirect safety, remember-me and the inline error.
    - Signup gets a 3-level strength hint (<8 too short, 8–11 acceptable, ≥12 secure). Validation is unchanged.
    - Forgot uses the neutral copy.
    - Reset keeps `?token=` and the 900 ms redirect.
    - Accept-invite shows loading, success and the three mapped errors.

## Risks / Trade-offs

- [Extra queries and new filters on the activity endpoint] → Bounded batched `IN` lookups per page. Only single-column indexes exist today (`warehouse_id`, `actor_user_id`, `event_type`), so an additive Alembic migration creates `(warehouse_id, created_at, id)` and `(warehouse_id, entity_id, created_at)`. The migration only adds indexes and is reversible.
- [`stock_after` computation inside the transaction adds a query] → It reuses the stock calculation helper already used for the response, within the same session.
- [Field names in `item.updated` could reveal private data] → Field names only, never values. The item name is already visible to members.
- [Moving invitations off Warehouses changes where admins look for it] → The Warehouses page shows a short link «Invita desde Miembros» on admin warehouses.
- [Sequential multi-restore can partially fail] → The summary toast reports restored and failed counts and keeps the failed rows selected.

## Migration Plan

1. Backend first: the API changes are additive, so the current frontend keeps working. Then the frontend release.
2. One schema migration that only adds two indexes; no data is rewritten. Old events render through fallbacks.
3. Rollback: redeploy the previous images. The new metadata keys and event types are ignored by the old UI, which shows `event_type` raw as today.
