# Proposal

## Why

The visual and code review of the current frontend found several problems:

- 2,300 lines of inline CSS and about 140 hard-coded colours, plus a prebuilt Material M2 theme mixed with custom pink checkboxes.
- Info messages shown in red.
- US date formats.
- Native `confirm()` dialogs.
- A toolbar that shows the warehouse UUID and the wrong role on Profile and Warehouses.
- A Service Worker that registers under `ng serve` and fills the console with 404 and NG05604 errors.
- No end-to-end safety net, which is what lets us change every screen without losing any function.

The owner approved a navigable prototype of a new UI: https://claude.ai/artifact/ECdb1gBmQsaVXwzeHVPLGW. This change lays the shared foundation every redesigned screen builds on. Screen redesigns come in three follow-up changes:

- `redesign-inventory-and-items`
- `redesign-boxes-intake-and-scan`
- `redesign-history-admin-and-access`

## What Changes

- **End-to-end safety net first.**
  - A Playwright suite with mocked API fixtures walks every current route and the key flows on desktop (1440) and mobile (390).
  - It runs locally and as a new PR quality gate.
  - Follow-up changes extend it. Its existing journeys must keep passing, which proves no function is lost.
- **Design system.**
  - Design tokens as CSS custom properties: colour, type scale (Inter), spacing, radii, elevation and status colours.
  - A Material theme generated from those tokens replaces the prebuilt `indigo-pink`.
  - Shared primitives: button variants, chip, status badge, stepper, empty state, section card and bottom sheet.
  - Inline hard-coded colours are no longer allowed in new or redesigned components.
- **New application shell, matching the prototype.**
  - Desktop: a grouped sidebar (Inventario: Inicio, Cajas, Lotes, Escanear; Historial: Actividad, Papelera; Administración: Miembros, Conflictos, Configuración). It shows the active warehouse and role, the warehouse switcher, the user block, and counters (pending batches, trash).
  - A top bar with the global search entry (⌘K / Ctrl+K) and the sync status pill with its popover.
  - Mobile: a bottom tab bar (Inicio, Cajas, Escanear in the centre, Lotes, Más). «Más» groups Historial, Administración and Cuenta, with the warehouse switcher at the top.
  - Administration entries stay visible only to Administradores.
- **Consistent context.** Every authenticated route, including Profile and Warehouses, shows the warehouse name (never its UUID) and the real role, and keeps the admin entries.
- **Feedback conventions.**
  - Toasts for information and success, with «Deshacer» where an action can be reverted.
  - Inline errors in error style.
  - Destructive confirmations in an accessible dialog instead of `confirm()`.
  - Information is never shown in error colour.
- **Spanish (Spain) locale and voice.**
  - `LOCALE_ID` `es-ES` for dates, numbers and relative times.
  - One copy guide: informal «tú», consistent vocabulary (artículo, caja, lote, almacén) and no raw codes or UUIDs in the UI.
- **Responsive and accessible baseline.**
  - On mobile, no horizontal scroll at any width from 320 px. Chips and actions wrap or become grids instead of scrolling sideways.
  - Touch targets at least 44 px.
  - Visible focus and labelled icon-only controls.
- **Developer fix.** A real `development` build configuration, so the Service Worker is not registered under `ng serve`.
- **Gradual Angular modernisation.** Shared and new components use built-in control flow (`@if`/`@for`), signals and `OnPush`. Existing screens migrate when their redesign change touches them.

No backend or API change. No functional behaviour is removed.

## Capabilities

### New Capabilities

- `app-navigation`: Application shell and navigation on desktop and mobile:
  - grouped sections and role-based visibility;
  - warehouse context and switcher;
  - global search entry;
  - sync status indicator;
  - the «Más» hub.
- `ui-conventions`: Cross-screen interface rules:
  - feedback (toasts, undo, confirmations, info vs error);
  - Spanish locale and voice;
  - no horizontal scroll on mobile;
  - minimum touch targets;
  - accessible labelling and focus.

### Modified Capabilities

- `pr-quality-gates`: Pull requests must also run the end-to-end UI journeys.
- `offline-and-sync`: Manual sync is offered from the sync indicator (for any member, within the existing queue permissions) and from documented explicit gestures, as well as from Settings. It is still never automatic on reconnect.

## Impact

- Frontend:
  - `styles.css` (tokens, theme), `angular.json` (development configuration, styles), `main.ts` (`LOCALE_ID`, `registerLocaleData`).
  - `shell/` (new layout), new shared UI components and a feedback service replacing `confirm()` call sites.
  - New `frontend/e2e/` with Playwright config and fixtures.
  - New devDependency `@playwright/test`.
- CI: a new `frontend-e2e` job in `.github/workflows/pr-quality-gates.yml`.
- Screens other than the shell keep their current layout until their redesign change. Until then they only receive the new theme and the `confirm()` and info-colour fixes.
- Release: a frontend minor version bump, so installed PWAs pick up the new shell.
