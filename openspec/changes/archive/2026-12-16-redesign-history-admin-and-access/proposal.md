# Proposal

## Why

The remaining screens are the roughest:

- Actividad shows raw event codes (`stock.adjusted`) and user UUIDs, so it is unreadable.
- Papelera is two bare lists.
- Settings is one long admin page.
- Conflicts show JSON payloads first.
- Members and invitations are split between two screens.
- The access screens (login, signup, recovery, reset, invite) use the old look.

The approved prototype (https://claude.ai/artifact/ECdb1gBmQsaVXwzeHVPLGW, boards «Actividad», «Papelera», «Configuración», «Acceso» and their mobile versions) defines the target. This change depends on `redesign-ui-foundation`, and on `secure-password-reset-delivery` for the recovery copy.

## What Changes

- **Readable activity:**
  - Each event becomes a sentence, for example «Ana sumó 1 unidad a Taladro percutor (ahora 2)», with an icon by type, the time, and a link to the item, box or batch.
  - Events are grouped by day (Hoy, Ayer, fechas `es-ES`).
  - Filters by type (Stock, Altas, Movimientos, Ediciones, Papelera, Lotes, Administración) and by person, plus search.
  - «Cargar actividad anterior» paginates.
- **Additive activity API:** `GET /warehouses/{id}/activity` adds `actor_display_name` and `entity_label` to each event, and accepts the optional filters `event_group`, `actor_user_id` and `entity_id` and a `before` cursor. Existing fields and the default behaviour are unchanged.
- **Activity coverage gaps closed:** editing an item (`PATCH`) now records `item.updated` (with the names of the changed fields only) or `item.moved` (origin and destination box ids and names). `stock.adjusted` adds `stock_after` to its metadata. These are recorded in the same transaction as the change, like the stock adjustment, and older events still render.
- **«Últimos movimientos»** in the item detail of the inventory redesign, using the `entity_id` filter.
- **Papelera:**
  - tabs Artículos and Cajas with counts, search, the origin box path and «borrado hace X»;
  - Restaurar one item, or several with a selection;
  - an undo toast;
  - the restore error hint for a box whose parent is deleted is kept;
  - there is no permanent delete, as today.
- **Configuración (admin):**
  - sections Correo, IA, Sincronización and Copias, each with a status dot (configured, needs attention);
  - every current field and action is kept: SMTP with masked password and test; Gemini provider, output language, masked key, auto-tags, auto-alias, workers 1–8, model order with reset; sync state with Forzar sync, Refrescar and Ir a conflictos; export and import;
  - import now asks for confirmation in a dialog that names the file, before sending it.
- **Conflictos (admin):** each conflict shows the affected item or box by name, what changed on the server and on the device, and Mantener servidor / Mantener cliente. The technical detail (command id, versions, JSON) is collapsed.
- **Miembros (admin):**
  - list with role select and «Guardar rol», Retirar through the confirm dialog, and the effective permissions table;
  - **invitations created here** for the active warehouse: optional email, role, the link to copy and the delivery state;
  - Almacenes no longer shows the invite form, and switching warehouse covers inviting to another one.
- **Almacenes and Perfil:** restyled with the same data and actions (open, default, delete with typed name, create; display name, password change, the app/PWA panel and admin diagnostics).
- **Access screens:**
  - a split layout on desktop and a single column on mobile, with the headline «Sabe qué hay en cada caja sin abrirla»;
  - login with «Mantener la sesión en este dispositivo»;
  - signup with a password strength hint (same minimum of 8);
  - recovery with the neutral confirmation;
  - reset and accept-invite with clear states.
- The parity inventory sections Auth, Warehouses, Profile, Trash, Activity, Conflicts, Members and Settings are ticked.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `admin-settings-and-activity`:
  - activity readable in sentences, with names, day grouping, filters and pagination;
  - item edits and moves recorded, and stock events carry the resulting quantity;
  - trash with origin and multiple restore;
  - settings by sections with status;
  - import confirmed before applying.
- `memberships-and-invitations`: Administradores invite from Miembros for the active warehouse.
- `offline-and-sync`: Conflicts identify the affected entity by name before any technical detail.
- `boxes-and-items`: The item detail shows that item's recent movements.
- `identity-and-profile`: Signup shows a password strength hint without changing the password rules.

## Impact

- Backend: `warehouses.py` `get_activity` (filters, cursor, label resolution), `ActivityEventResponse` (two optional fields), `items.py` `PATCH` and `stock/adjust` (new events and metadata), and tests. One additive Alembic migration with two activity indexes and no data change. It reads existing tables, including soft-deleted entities.
- Frontend:
  - `activity/`, `trash/`, `settings/`, `conflicts/`, `members/`, `warehouses/`, `profile/`, `auth/*`, `invites/`;
  - the item detail panel from `redesign-inventory-and-items`;
  - TypeScript models aligned with the new optional fields.
- API compatibility: purely additive. Old clients ignore the new fields and parameters.
- The e2e journeys are extended. A frontend minor version bump and a backend minor version bump.
