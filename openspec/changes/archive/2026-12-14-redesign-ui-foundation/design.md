# Design

## Context

The motivation is in proposal.md. The visual target is the approved prototype (https://claude.ai/artifact/ECdb1gBmQsaVXwzeHVPLGW):

- desktop shell with a sidebar, a top bar and the ⌘K search;
- mobile bottom tabs and the «Más» hub;
- look: Inter, background `#F5F6F8`, cobalt accent `#2457D6`, ink `#111827`.

Today's functions are listed in [parity-inventory.md](parity-inventory.md). This change and the three screen changes use it as their no-loss checklist.

Current technical state:

- Angular 20 standalone components with inline templates.
- Legacy `*ngIf` and `*ngFor` everywhere, no `OnPush`, eager routes.
- Prebuilt `indigo-pink` M2 theme.
- `MatSnackBar` behind `NotificationService`.
- `angular.json` has an empty `development` configuration, so `ng serve` builds with production defaults and `isDevMode()` is false. The Service Worker therefore registers in development.

## Goals / Non-Goals

**Goals:**

- A safety net that proves parity before any screen is restyled.
- Tokens and primitives that the three screen changes reuse.
- The new shell on desktop and mobile.
- Feedback, locale and responsive rules enforced once, centrally.

**Non-Goals:**

- Redesigning screen bodies; that is the follow-up changes.
- Backend or API changes.
- Dark mode.
- Translating to other languages.
- Replacing Angular Material wholesale.

## Decisions

1. **End-to-end tests: Playwright with a mocked API, written before restyling.**
   - Add `@playwright/test` and a `frontend/e2e/` project with two device profiles, desktop 1440×900 and mobile 390×844 (touch), plus a 320 px width check.
   - Tests serve the production build and intercept `/api/**` with deterministic fixtures: two warehouses, both roles, boxes, items, batches, trash, activity and conflicts. They run without a backend or database, which keeps CI fast and reliable.
   - Journeys cover every section of the parity inventory, using roles and visible text rather than CSS selectors, so they survive the redesign.
   - Shared helpers assert:
     - no horizontal overflow (`scrollWidth <= innerWidth`) on every visited screen in the mobile profiles;
     - no `dialog` event of type `confirm`, `alert` or `prompt`.
   - The suite lands green against the current UI first. Each screen change then updates the selectors it has to, but never removes a journey.
   - Alternatives rejected:
     - Running against a real backend in CI: slower, needs Postgres and seeding, and adds flakiness.
     - Screenshot diffs: these would fail on purpose with every redesign.
2. **Tokens as CSS custom properties plus a generated Material theme.**
   - `styles/tokens.css` defines `--mw-color-*` (surface, ink, muted, accent, success, warning, danger, info, with their tints), `--mw-font-*`, `--mw-space-*`, `--mw-radius-*` and `--mw-shadow-*`.
   - A Material 3 theme (`mat.theme` with a custom palette derived from the accent) replaces `indigo-pink`. Form fields, checkboxes, menus and dialogs then match the prototype instead of pink.
   - New and redesigned components use only tokens. A unit test scans the styles of the shared and redesigned folders for raw hex colours. It covers new code without failing on legacy screens, and needs no new lint dependency.
3. **Shell layout, one component.**
   - `ShellComponent` is rebuilt with CDK `BreakpointObserver`:
     - ≥1024 px: a persistent sidebar;
     - 600–1023 px: a collapsible sidebar;
     - <600 px: bottom tabs plus the «Más» route.
   - Navigation entries are one typed config: id, label, icon, route, section, admin-only flag and badge source. The sidebar and the «Más» page render from it, so role filtering exists in one place.
   - Badge sources:
     - batches pending review: from the batch list summary;
     - trash count: from the existing trash endpoints, loaded lazily and refreshed on navigation.
   - `/app/more` is a new mobile route. On desktop it redirects to Home.
4. **Warehouse context fix.**
   - The role and name come from `WarehouseService` signals, refreshed by `overview()` when the shell loads, on every authenticated route.
   - The previous derivation depended on screens calling `list()` or `overview()`, which is what broke Profile and Warehouses.
   - The UUID fallback is removed. While loading, the shell shows a skeleton.
   - The switcher is a menu (bottom sheet on mobile) listing the warehouses with their roles. Choosing one reuses the existing «Abrir» selection logic and navigates to `/app/home`.
5. **Global search.**
   - The top bar field navigates to `/app/home?q=` on Enter.
   - Home already debounces `q` and will read it from the query string. That wiring is done here so the shell contract is complete; Home's visual redesign comes later.
   - ⌘K/Ctrl+K is bound with a host listener scoped to the shell. It only focuses the field and never fires while another text input has focus.
6. **Sync indicator.**
   - A pill fed by `SyncService`: queue length, `online$` and the last sync time. States: «Al día», «N pendientes», «Sin conexión».
   - Its popover offers «Sincronizar ahora» (the existing `pushQueue` then `pull`, as «Enviar pendientes» does, within the Contribuidor permissions) and, for admins, a link to Conflictos.
   - Home's «Enviar pendientes» button stays until the inventory change removes it in favour of the pill. Nothing is lost in between.
7. **Feedback service.**
   - `NotificationService` gains `success | info | error | undo(message, onUndo)` with token-based styling.
   - An info message can no longer use error styling: there are separate panel classes, and the API that wrote info text into error fields (`setActionInfo`) is removed.
   - A `ConfirmDialogService` (MatDialog) returns `Promise<boolean>`. It takes title, element name, destructive label and an optional typed confirmation.
   - Every `confirm()` call site from the inventory is migrated here, keeping its exact semantics:
     - batch delete;
     - item delete (×3);
     - box force delete;
     - batch delete;
     - draft delete;
     - member removal.
   - The undo toast is used where the inventory change adds undo; here only the API exists.
8. **Locale and copy.**
   - `registerLocaleData(localeEs)` and `LOCALE_ID: 'es-ES'`. A small `relativeTime` pipe built on `Intl.RelativeTimeFormat('es')`.
   - `docs/ui-copy.md` records the voice (tú), the vocabulary (artículo, caja, lote, almacén; «Warehouse» becomes «Almacén» in the UI) and the rule against UUIDs or raw codes.
   - The shell and shared components follow it now. Screen texts change in their own changes.
9. **Development build configuration.** `development` gets `optimization: false`, `extractLicenses: false` and `sourceMap: true`. `isDevMode()` is then true under `ng serve`, so the existing `enabled: !isDevMode()` stops registering the Service Worker. The production config is unchanged.
10. **Modernisation boundary.** New components use `@if`/`@for`, `input()`/`output()` signals and `ChangeDetectionStrategy.OnPush`. Legacy screens are not migrated here, which avoids a large behaviour-neutral diff mixed with the shell change.

## Risks / Trade-offs

- [Mocked API fixtures can drift from the real contract] → Fixtures are typed with the existing TypeScript interfaces, so the compiler catches drift. Backend integration stays covered by pytest. The manual check in tasks runs one pass against the real stack.
- [The M3 theme changes the look of legacy screens before their redesign] → Accepted and intended (the pink checkboxes go away). The e2e journeys guard behaviour, and a manual visual pass is in tasks.
- [Bottom tabs reduce the vertical space on mobile] → 64 px tab bar with safe-area inset. The existing compact-viewport scenario for Warehouses keeps passing.
- [⌘K conflicts with browser shortcuts] → Only Cmd/Ctrl+K is bound, which browsers do not reserve on page content, and `preventDefault` is called only when focus is not inside an editable field.

## Migration Plan

1. Land the e2e suite against the current UI and the new CI job in the same PR, green, before the shell commits.
2. Ship as a frontend minor release (0.4.0). The PWA update flow picks it up. No data migration.
3. Rollback: redeploy the previous frontend image. Stored preferences and IndexedDB data are untouched.
