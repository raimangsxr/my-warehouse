# Tasks

## 1. Activity backend (additive)

- [x] 1.1 Add the Alembic migration with the indexes `(warehouse_id, created_at, id)` and `(warehouse_id, entity_id, created_at)`. Verify upgrade and downgrade on PostgreSQL and the existing migration validation.
- [x] 1.2 Extend `get_activity` with `event_group`, `actor_user_id`, `entity_id`, the `before` cursor and `created_at DESC, id DESC` ordering, keeping the default behaviour. Verify with pytest:
  - each filter;
  - two consecutive pages with no duplicates or gaps;
  - the unfiltered response unchanged apart from the new fields;
  - authorization for a non-member.
- [x] 1.3 Resolve `actor_display_name` and `entity_label` with batched lookups (items and boxes including deleted, batches, users) and fall back to `metadata.name`. Verify with pytest for each entity type, a deleted item and a bounded query count.
- [x] 1.4 Record `item.moved` and `item.updated` (field names only) in `PATCH /items/{id}`, and add `stock_after` to `stock.adjusted`, all in the same transaction. Verify with pytest for the metadata, a rollback when the activity write fails, and an unchanged duplicate `command_id`. Ruff must be clean.

## 2. Activity and trash frontend

- [x] 2.1 Align the TypeScript activity model and service (new optional fields and parameters), and implement `describeActivity` for every event type, with fallbacks for unknown types and for events without `stock_after`. Verify with unit tests per event type.
- [x] 2.2 Build the Actividad screen (day groups, type and person filters, search, «Cargar actividad anterior», `?entity=` support) on desktop and mobile. Verify the readable-activity and filter/pagination scenarios in e2e.
- [x] 2.3 Add «Últimos movimientos» to the item detail panel and the mobile detail (`entity_id`, `limit=5`, «Ver toda la actividad», hidden when empty). Verify both `boxes-and-items` scenarios in e2e.
- [x] 2.4 Build Papelera with tabs and counts, search, origin path, «borrado hace X», single and multiple restore with progress, undo, and the parent-deleted hint. Verify the trash scenarios and the Trash parity bullets in e2e.

## 3. Administration

- [x] 3.1 Rebuild Configuración as sections (Correo, IA, Sincronización, Copias) with status dots, keeping every SMTP, Gemini LLM, sync and export field and action, and add the import confirmation dialog. Verify the settings and import scenarios and the Settings parity bullets in e2e.
- [x] 3.2 Rebuild Conflictos with entity names resolved from the item and box endpoints (cached), the change summary, the two resolve actions and collapsed technical detail. Verify the conflict scenarios in e2e.
- [x] 3.3 Rebuild Miembros with the invite form for the active warehouse (email, role defaulting to Contribuidor, copyable link, delivery state), role change with «Guardar rol» and the 409 message, Retirar with the confirm dialog, and the permissions table. Remove the form from Almacenes and add the «Invita desde Miembros» hint. Verify the invitation scenarios and the Members parity bullets in e2e.

## 4. Account and access

- [x] 4.1 Restyle Almacenes (cards with counts and members, open, default, delete with typed name, create, version footer) and Perfil (name, password, app/PWA panel with admin diagnostics). Verify the Warehouses and Profile parity bullets in e2e.
- [x] 4.2 Rebuild login, signup (strength hint), forgot (neutral copy), reset and accept-invite in the split desktop layout and single mobile column, with the «Sabe qué hay en cada caja sin abrirla» headline, redirect safety and remember-me. Verify the strength scenarios, the Auth parity bullets and no overflow at 320 px in e2e.

## 5. Integration verification

- [x] 5.1 Tick the Auth, Warehouses, Profile, Trash, Activity, Conflicts, Members and Settings sections of `parity-inventory.md` against the e2e journeys. Bump the frontend and backend minor versions, then run the backend suite on PostgreSQL, Ruff, the frontend unit suite, the build, the e2e suite, `openspec validate --all --strict` and `git diff --check`. Do a manual pass against the local stack with two members, and review the diff.

## Workflow follow-up

- Release through the existing process after approval, backend before frontend; this change does not publish or deploy.
- Archive this change once verified. This closes the redesign series.
