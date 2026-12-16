# Functional parity inventory (frontend, before redesign)

This is the checklist for the redesign changes. Every bullet must stay reachable after its screen is redesigned, unless a change's design explicitly moves or replaces it. The end-to-end suite of `redesign-ui-foundation` encodes these journeys. Each later change ticks its section.

It was taken from the code on `main` at commit `edb673e`. Paths are relative to `frontend/src/app/`.

## Cross-cutting

- Guards:
  - `authGuard` → `/login?redirect=<url>`.
  - `guestGuard` → `/app`.
  - `warehouseSelectedGuard`: with no selection → `/app`. A selected warehouse that no longer exists is cleared, with the snack «Este almacén ya no está disponible». On a network failure the guard lets you in.
  - `warehouseEntryGuard`:
    - no warehouses → `/app/warehouses`.
    - otherwise → the default warehouse. If the default is invalid it falls back to the oldest membership, stores that as the new default and shows an info snack.
    - offline → `/app/home` if a warehouse is selected, else `/app/warehouses`.
  - `warehouseAdministratorGuard`: non-admins get a snack and go to `/app/home`. Offline it uses the cached role.
- Auth interceptor:
  - Adds the bearer token.
  - On 401 with a persistent session it refreshes and retries; if that fails it clears tokens and goes to `/login?redirect=`.
  - On 401 without a persistent session it clears tokens and redirects the same way.
- Storage:
  - localStorage: `mw_access_token`, `mw_refresh_token`, `mw_persistent_session`, `mw_selected_warehouse_id`, `mw_device_id`, `home_view_mode`, `box_detail_view_mode`.
  - sessionStorage: `my-warehouse:pwa-updated-version`.
- The warehouse selection changes on: Open (Warehouses), accept invite, create warehouse, the entry guard, and scan resolution (which can switch to another warehouse). Logout clears it.
- SyncService:
  - IndexedDB stores `commands`, `meta`, `conflicts`.
  - Only connectivity failures (status 0) queue a command, and only favorite toggles and ±1 stock on Home and Box detail.
  - Nothing is sent automatically: «Enviar pendientes» (Home, any role) or «Forzar sync» (Settings, admin).
  - Pull reads up to 10 pages; resolve is followed by a pull; there is a purge per warehouse.
- PWA:
  - Captures the install prompt; detects standalone and iOS.
  - Checks for updates once at startup; the update is applied only from Profile.
  - After reload, the shell shows the snack «App actualizada correctamente a la versión X».
  - At startup it purges the legacy `/media/` cache.
- Private media directive: authenticated blob loading and lazy loading. Offline it marks `unavailable` and reloads when back online; 401/403 mark `forbidden`.
- Notifications: a MatSnackBar service with success, error and info variants. MatDialog is used only for deleting a warehouse. `confirm()` is used in Home batch delete, item delete (Home, Box detail, Item form), box delete-then-force, batch delete, draft delete and member removal.

## Shell

- Sidenav:
  - `over` at ≤900 px, `side` otherwise.
  - Entries: Warehouses (always); Inicio, Cajas, Lotes, Escanear QR, Papelera and Actividad (with a warehouse); Conflictos, Miembros and Configuración (admin only).
- Toolbar:
  - Warehouse/role button linking to `/app/warehouses`.
  - Icons for Escanear, Lotes and Añadir por foto.
  - Account menu: name and email, Perfil, Cerrar sesión.
- Logout:
  - POST logout. On a network error it clears tokens locally and shows an error snack; on success an info snack.
  - In both cases it clears the selection and goes to `/login`.
- Loads `me()` on startup if needed.

## Auth

> **Ticked by `redesign-history-admin-and-access`** (e2e `journeys/auth.e2e.ts`; unit specs in `auth/`, `invites/`). Every bullet is kept inside the shared `mw-auth-layout` (brand panel on desktop, one column on phones, headline «Sabe qué hay en cada caja sin abrirla»). «Password» reads «Contraseña», «Recuperar contraseña» reads «¿Olvidaste la contraseña?», and «Ir a warehouses» reads «Ir a mis almacenes». The progress bar became the button's loading state. Signup adds the strength hint; the 8-character minimum is still the only rule.

- Login:
  - Email; password (min 8); «Mantener sesión en este dispositivo».
  - Shows a progress bar and an inline error.
  - Accepts a safe relative `?redirect=`, which it passes on to Signup.
  - Links to Crear cuenta and Recuperar.
- Signup: email and password (min 8), then auto-login without remember-me. If that login fails it goes to `/login?redirect`. Link «Ya tengo cuenta».
- Forgot password: email. Changed by `secure-password-reset-delivery`, which shows a neutral message and no token.
- Reset password:
  - Token (prefilled from `?token=`, min 10) and new password (min 8).
  - On success: message, then `/login` after 900 ms.
- Accept invite (`/invites/:token`, requires auth):
  - Accepts automatically. On success it selects the warehouse, makes it the default if there is no valid one, and goes to `/app/home`.
  - Errors: 400 expired or used, 403 other email, 404 invalid.
  - Button «Ir a warehouses».

## Warehouses

> **Ticked by `redesign-history-admin-and-access`** (e2e `journeys/warehouses.e2e.ts`, `journeys/shell.e2e.ts`). Every bullet stays, except «Invitar miembro», which moved to Miembros for the active warehouse with the same call, link, token and delivery message. Almacenes now shows the «Invita desde Miembros» hint, and administrators get an «Invitar» button per card that opens that warehouse's Miembros.

- Cards from `overview()`:
  - name, role, Activo, Predeterminado;
  - counts: artículos, unidades, cajas, lotes abiertos;
  - member list with names, emails and roles.
- Footer: app version.
- Actions:
  - Abrir: disabled for the active warehouse.
  - Marcar por defecto.
  - Eliminar (admin, online only):
    - opens a dialog that requires the exact name typed;
    - then clears the selection, purges local IDB data and refreshes `me()`;
    - mapped errors: name mismatch, batches processing, admin required.
- Crear warehouse: shown when you have none or administer any. Name max 120; selects the new warehouse and goes to Home; a 403 has its own message.
- Invitar miembro: shown when you administer any warehouse.
  - Fields: admin warehouse; optional email; role (Contribuidor by default, or Administrador).
  - Shows the link, the token and the delivery message.
- States: loading, error, empty.

## Profile

> **Ticked by `redesign-history-admin-and-access`** (e2e `journeys/profile.e2e.ts`; unit spec `profile/`). Every bullet is kept. «Seguridad» reads «Contraseña», and the diagnostics sit in a «Diagnóstico» block shown only to administrators.

- Display name (max 120; empty → null); email read-only.
- Change password: current and new (min 8); the form resets on success.
- Application panel:
  - Instalada; versión; nueva versión; última comprobación.
  - Admin-only diagnostics: SW, install prompt, update pending, last error, iOS hint, API-not-cached note.
  - Buttons: Instalar (when available), Buscar actualización, Aplicar actualización (when available).

## Home

> **Ticked by `redesign-inventory-and-items` (e2e `journeys/home.e2e.ts`, `journeys/shell.e2e.ts`).** Every bullet stays reachable, with these moves and replacements from its design:
> - «Nuevo elemento» → the «Añadir» header menu and mobile FAB (Lote de fotos, Artículo a mano, Caja nueva).
> - «Enviar pendientes» → the shell sync pill («Sincronizar ahora»), for any role.
> - «Solo favoritos», «Stock = 0» → the Favoritos and Sin stock chips, plus Con foto; «Quitar tag» → «Quitar etiqueta» (tag row on desktop, «Etiquetas» sheet on phones).
> - Batch panel → selection mode with the contextual bar; the target box comes from the box picker; Papelera uses undo instead of a confirm.
> - The count adds units and boxes; cards are forced on phones (<600 px), where rows replace cards.
> - Per-item delete uses undo instead of a confirm; edit, move and reprocess also live in the detail panel or screen.
> - Photo preview kept on cards and list (hover, pin, modal on touch, Escape).


- «Nuevo elemento» → `/app/items/new`.
- «Enviar pendientes (N)»: push the queue; disabled when empty; error when offline; after success it reloads and shows a snack with counts.
- Filters:
  - search `q` (title, description, tags, alias, location; debounced);
  - «Solo favoritos» and «Stock = 0»;
  - weighted tag cloud, one tag at a time, plus «Quitar tag».
- Batch actions (a collapsible panel; collapsing clears the selection):
  - checkboxes, selected count, target box select;
  - Mover, Marcar favorito, Quitar favorito, Borrar (confirm).
- Results:
  - count;
  - Cards/Lista toggle on desktop, stored in `home_view_mode`; cards are forced at ≤700 px;
  - empty state.
- Per item:
  - favorite and stock ±1, queued offline with an optimistic update and info message;
  - edit;
  - reprocess tags (admin, on cards), which reloads the tag cloud;
  - delete to trash (confirm).
- Photo preview:
  - desktop: hover panel, pinned by click or Enter/Space;
  - touch or ≤1024 px: modal;
  - Esc closes it;
  - shows photo, name, description, location, stock, path, tags, aliases, favorite.

## Shared item components

> **Ticked by `redesign-inventory-and-items`** (unit specs in `inventory/`, e2e `home.e2e.ts` and `boxes.e2e.ts`). Card actions live in the «Más acciones» menu on every size (Editar, Reprocesar etiquetas for admins, Papelera) beside the favourite star and the stepper. The touch guard became the `mwSwipe` click suppression. The list quirk is fixed: every member sees «−», and reprocess is shown only to admins.


- Card:
  - avatar, name, description, box path (inbound style, optional path links), stock ±;
  - desktop buttons: favorite, edit, reprocess, delete;
  - mobile: favorite plus a menu (Editar, Reprocesar, Borrar);
  - optional checkbox;
  - touch guard: moving ≥12 px suppresses the click for 500 ms.
- List: select, item, path, stock ±, tags (two, then +N), actions. Quirk: «−» is hidden when `!canReprocess`, and reprocess is not gated by role.

## Boxes

> **Ticked by `redesign-boxes-intake-and-scan`** (e2e `journeys/boxes.e2e.ts`, `journeys/shell.e2e.ts`; unit specs in `boxes/`). Every bullet stays reachable, with these moves from its design:
> - The tree and the per-node actions become the explorer: the overview tiles, plus the tree pane beside the detail from 1024 px. Levels 0–1 open the first time; each node shows the name, inbound badge, code and recursive item count. The path, sub-box count and the rest move to the box detail. A «Filtrar cajas» filter was added.
> - Ver → selecting the box. Imprimir etiqueta, Renombrar, Mover and Papelera move to the labelled actions of the box detail. Mover and Nueva caja use a dialog with a native parent select, which excludes the box and its descendants.
> - The QR is generated locally as an inline SVG (`qrcode-generator`) with the same content (the `qr_token`). Nothing is sent to `api.qrserver.com`.
> - Papelera: an empty box goes straight to trash. A box with content asks for confirmation through the in-app dialog before the recursive force delete.


- Nueva caja: optional name, parent (Raíz or a path).
- Tree:
  - expand and collapse; levels 0–1 open the first time;
  - per node: level, name, inbound badge, path, recursive item and sub-box counts, short code.
- Per node:
  - Ver;
  - Imprimir etiqueta (popup with QR from `api.qrserver.com`, print, close);
  - Renombrar inline;
  - Mover (parent select excluding the box and its descendants);
  - Papelera (disabled for inbound; if it fails, confirm a recursive force delete).

## Box detail

> **Ticked by `redesign-boxes-intake-and-scan`** (e2e `journeys/boxes.e2e.ts`). Every bullet stays reachable, with these moves from its design:
> - Labelled actions: Imprimir etiqueta QR; «Nuevo elemento» → «Añadir artículo» (`items/new?boxId`); «Captura masiva» → «Nuevo lote en esta caja» (`batches?boxId&lockBox=1`).
> - «Añadir por foto» is removed from the box. The item form's «Rellenar con una foto» keeps the single-photo flow.
> - Code and QR token are shown as text in the header, with breadcrumbs that reload the box.
> - Items show the description or «Sin descripción», and where they are («Directamente aquí» or the sub-path). Phones (<600 px) show inventory rows with swipe actions.


- Imprimir etiqueta.
- Nuevo elemento (`items/new?boxId`).
- Añadir por foto (`items/from-photo?boxId&lockBox=1`).
- Captura masiva (`batches?boxId&lockBox=1`).
- Code and QR token chips.
- Search inside the box (recursive).
- Results count; Cards/Lista stored in `box_detail_view_mode`; path links.
- Item actions as on Home: offline queue, confirm before delete, preview, Esc.
- If the box fails to load: snack, then `/app/boxes`.

## Batches list

> **Ticked by `redesign-boxes-intake-and-scan`** (e2e `journeys/batches.e2e.ts`). Every bullet is kept. The counts use the review statuses (Procesando, Listos, Revisar, Sin identificar, Guardados) and show only non-zero values. The box select is a native select.


- Query parameters:
  - `?batchId` redirects to the batch;
  - `?boxId&lockBox=1` locks the box and changes the back label;
  - the legacy `items/intake-batch` route redirects here.
- Nuevo lote: box (defaults to the first box), optional name (max 120).
- List (limit 80, including committed):
  - name or «Lote sin nombre», box, status, age, counts;
  - Abrir; Eliminar (disabled while processing; confirm); refresh.

## Batch detail

> **Ticked by `redesign-boxes-intake-and-scan`** (e2e `journeys/batches.e2e.ts`; unit specs in `batches/`). Every bullet stays reachable, with these moves from its design:
> - The board columns become a grid with status filter chips (Todos, Procesando, Listos, Revisar, Sin identificar, Guardados) and counts. The quantity stepper is kept on the cards.
> - «Guardar procesados» → the contextual save bar: complete, partial or nothing ready. It still calls `commitBatch({})`, which commits `ready` drafts only.
> - «Marcar como procesado» → «Marcar como listo», now for `review` drafts too (name required). The editor's Eliminar reads «Eliminar del lote».
> - AI failures are gathered into one notice with «Reprocesar N fotos» (and «Configurar IA» for admins). The per-draft error remains in the editor.
> - The editor is an aside on desktop and a bottom sheet below 1024 px. On phones the sheet opens on a tap; the priority only preselects.
> - Polling every 5 s, paused while the tab is hidden. Photos left `uploaded` (no AI key) are started once, so they reach their error instead of staying in processing.
> - The upload queue continues after a failed photo.


- Polling every 5 s.
- Header:
  - back, title, box, age, count;
  - Añadir foto, Guardar procesados (commit), Reprocesar errores, Eliminar lote (confirm).
- Capture:
  - camera overlay with Capturar, Repetir, Aceptar y siguiente, Subir desde galería;
  - falls back to a multi-file picker.
- Upload queue:
  - in memory, sequential;
  - counts, «Reintentar fallos», remove per entry.
- Board:
  - columns Nuevo, Procesado, Error, Guardado;
  - selecting a card by click, Enter or Space;
  - quantity −/+ (1–9999) on processed and saved drafts (on saved drafts it edits the stock).
- Editor:
  - opens automatically on the first draft by priority: error, then processed, then new, then saved;
  - photo, status, confidence, quantity;
  - fields: name, description, tags, aliases; unsaved edits survive the refresh;
  - warnings and error;
  - actions: Guardar cambios, Reprocesar IA por foto, Reprocesar IA por título, Marcar como procesado (error drafts only; name required), Eliminar (confirm);
  - read-only while committing, while processing and once committed.

## Item form

> **Ticked by `redesign-inventory-and-items`** (e2e `journeys/items.e2e.ts`). The Caja field no longer defaults to the first box: it starts empty unless `?boxId` is set. «URL foto» became the photo tile (Subir, Cambiar, Quitar, «Usar una URL»), with «Rellenar con una foto» keeping `boxId` and `lockBox`. Tags and aliases are chip inputs that submit the same arrays. «Restaurar» shows only for a trashed item, and «Borrar» only for an active one.


- Artículo/Caja toggle (`?type=`); hidden when the box is locked. The Caja variant uses a parent box.
- Fields: Nombre (required, max 160), Caja (required; defaults to the first box), Descripción, Ubicación física, URL foto, Tags (CSV), Aliases (CSV).
- `?boxId`, `?lockBox=1`. If the locked box is missing: error and unlock.
- Photo draft from `history.state`: prefill, confidence and warnings.
- Edit mode: Guardar, Volver, Borrar (confirm), Restaurar. No stock or favorite fields.

## Add by photo

> **Ticked by `redesign-inventory-and-items`** (e2e `journeys/items.e2e.ts`). The flow is unchanged; it is reached from «Rellenar con una foto» in the item form and from Box detail, no longer from the shell toolbar. The file validation is shared with the form's photo tile.


- File input with `capture=environment`: png, jpg, webp, heic, heif; ≤10 MB; not empty.
- Preview, then Analizar: upload, then draft, then the item form with state and box lock. If the AI fails, the form opens with the photo only.
- Cancelar returns to the box or to Home.
- The selection is kept in memory for 15 minutes. Errors are shown inline.

## Scan

> **Ticked by `redesign-boxes-intake-and-scan`** (e2e `journeys/items.e2e.ts` «Escanear», `journeys/shell.e2e.ts`; unit specs in `scan/`, `services/recent-scans.spec.ts`). Every bullet stays reachable, with these moves from its design:
> - The manual submit reads «Buscar caja». A resolution shows the «Caja encontrada» card (path, items, «Abrir caja», «Nuevo lote aquí») instead of navigating at once. When it switches warehouse, the card says so.
> - `/app/scan/:qrToken` and `?token=` still navigate straight to the box.
> - Torch and camera switch are added where the device supports them. The 5 most recent scans per warehouse are kept on the device and cleared on logout.


- Camera:
  - Iniciar / Detener;
  - `BarcodeDetector` QR, polling every 700 ms on the rear camera;
  - errors for unsupported or denied.
- Manual code or QR token, then «Abrir caja».
- Resolution selects the box's warehouse (it may switch), shows a snack, and goes to `/app/boxes/:id`.
- Errors: 403, 404, 409 (ambiguous).
- `/app/scan/:qrToken` and `?token=` resolve automatically.

## Trash

> **Ticked by `redesign-history-admin-and-access`** (e2e `journeys/history-admin.e2e.ts` «Papelera», `journeys/shell.e2e.ts`; unit spec `trash/`). The bullets are kept in Artículos and Cajas tabs with counts. They add search, the origin path, «Borrado hace X», multiple restore with progress and «Deshacer». The parent hint names the deleted parent.

- Deleted boxes and deleted items, each with Restaurar.
- A box-restore error hints that the parent is deleted.
- Empty states.

## Activity

> **Ticked by `redesign-history-admin-and-access`** (e2e `journeys/history-admin.e2e.ts` «Actividad»; unit specs in `activity/`). The last 50 events stay the first page. The raw `event_type` and `actor_user_id` are replaced by Spanish sentences that name the person and the element, grouped by day. The screen adds type and person filters, a search, «Cargar actividad anterior» and `?entity=`. The empty state is kept.

- Last 50 events: `event_type`, short date, raw `actor_user_id`.
- Empty state.

## Conflicts (admin)

> **Ticked by `redesign-history-admin-and-access`** (e2e `journeys/history-admin.e2e.ts` «Conflictos»; unit spec `conflicts/`). Every bullet is kept. The entity is named, and the change is shown field by field against the server. The command id, versions, entity id and payload JSON are under the collapsed «Detalles técnicos».

- Actualizar (pull).
- Card fields: entity, versions, date, command id, payload JSON.
- Actions: Mantener servidor, Mantener cliente.
- Empty state.

## Members (admin)

> **Ticked by `redesign-history-admin-and-access`** (e2e `journeys/history-admin.e2e.ts` «Miembros»; unit spec `members/`). Every bullet is kept. «Guardar rol» appears once the role changes. The invitation form now lives here.

- List of members.
- Role select with «Guardar rol»: 409 when it would leave no admin; refreshes your own role.
- Retirar: not offered for yourself; confirm; 404 and 409 mapped.
- Static «Permisos efectivos» table.

## Settings (admin)

> **Ticked by `redesign-history-admin-and-access`** (e2e `journeys/history-admin.e2e.ts` «Configuración»; unit spec `settings/`). Every field and action is kept in the Correo, IA, Sincronización and Copias sections, each with a status dot; `#ia` still opens IA. The stored Gemini key is no longer put back in the field: an empty field keeps it, and show/hide applies to a new key. Import now asks for confirmation, naming the file.

- SMTP:
  - host, port, username;
  - password (empty keeps the current one; masked);
  - encryption, from address, from name;
  - Guardar; test email field and Test SMTP.
- LLM (Gemini):
  - provider, language es/en, API key with show/hide;
  - Auto-tags, Auto-alias;
  - workers 1–8;
  - order of the 4 models with up/down and «Restablecer orden»;
  - Guardar.
- Offline + Sync:
  - online state, queued commands, last seq, open conflicts;
  - Forzar sync, Refrescar estado, Ir a conflictos.
- Export JSON (file download); import JSON (file input, result counts).
