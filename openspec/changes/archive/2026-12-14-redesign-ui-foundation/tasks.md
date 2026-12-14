# Tasks

## 1. End-to-end safety net (against the current UI)

- [x] 1.1 Add `@playwright/test`, `frontend/e2e/playwright.config.ts` (desktop 1440×900, mobile 390×844 touch, compact 320×640), an npm script `e2e` that serves the production build, and typed API fixtures (two warehouses, Administrador and Contribuidor, boxes, items, batches, trash, activity, conflicts). Verify that `npm run e2e` starts and a smoke test passes.
- [x] 1.2 Add the shared helpers: a no-horizontal-overflow assertion on every visited page in the mobile profiles, and a failure on any `confirm`, `alert` or `prompt` dialog (tolerated in the legacy run only until 3.3). Verify with a test page that each helper fails when expected.
- [x] 1.3 Write journeys for every section of `parity-inventory.md` (auth and guards, shell, warehouses, profile, home, item components, boxes, box detail, batches, batch detail, item form, add by photo, scan, trash, activity, conflicts, members, settings), using roles and visible text. Verify that the suite passes against the current UI on all profiles.
- [x] 1.4 Add the `frontend-e2e` job to `.github/workflows/pr-quality-gates.yml` (Node 22, `npm ci`, install Chromium, `npm run e2e`) that uploads the report, traces and screenshots on failure. Verify that the job is green on the PR, and document the command in the README.

## 2. Design system

- [x] 2.1 Create `styles/tokens.css` with the colour, type, spacing, radius and shadow tokens from the prototype, load Inter, and replace `indigo-pink` with an M3 theme built from the accent in `styles.css` and `angular.json`. Verify that the build passes and the e2e suite stays green.
- [x] 2.2 Build the shared primitives: buttons, chips, status badge, quantity stepper, empty state, section card, bottom sheet and skeleton. Use `OnPush`, signal inputs and the new control flow. Verify with a unit test per primitive covering states and accessible names.
- [x] 2.3 Add the unit test that rejects raw hex colours in the styles of the shared and redesigned folders. Verify that it fails on a seeded violation and passes on the clean tree.

## 3. Feedback and locale

- [x] 3.1 Extend `NotificationService` with `success`, `info`, `error` and `undo` variants styled with tokens, and remove the paths that write info text into error fields (Home `setActionInfo` and similar). Verify with unit tests for each variant and for undo.
- [x] 3.2 Add `ConfirmDialogService` (focus on cancel, destructive styling, optional typed name). Verify with unit tests for keyboard confirm and cancel.
- [x] 3.3 Replace every `confirm()` and `window.confirm` call from the inventory (Home batch delete; item delete on Home, Box detail and Item form; box force delete; batch delete; draft delete; member removal) with the dialog, keeping the same follow-up behaviour, and switch the e2e dialog helper to strict. Verify that the e2e journeys for each case pass and no native dialog is raised.
- [x] 3.4 Register `es-ES` as `LOCALE_ID`, add the `relativeTime` pipe and write `docs/ui-copy.md` (tú, vocabulary, no identifiers). Verify with a unit test that the pipe outputs «hace 3 días» and dates render in `es-ES`.

## 4. Shell and navigation

- [x] 4.1 Create the typed navigation config (sections, admin-only flag, badges) and render the desktop sidebar from it, with the warehouse block, the user block and the active state. Verify the `app-navigation` scenarios for Administrador and Contribuidor with unit and e2e tests.
- [x] 4.2 Make the shell load the role and name from `overview()` on every authenticated route and remove the UUID fallback. Verify the Profile and Warehouses scenarios in e2e for an Administrador.
- [x] 4.3 Add the warehouse switcher (menu on desktop, bottom sheet on mobile) reusing the selection logic and navigating to `/app/home`. Verify the switch scenario in e2e.
- [x] 4.4 Add the top bar with the global search (Enter goes to `/app/home?q=`, Home reads `q`) and ⌘K/Ctrl+K focus that ignores editable fields. Verify the shortcut and cross-screen search scenarios in e2e.
- [x] 4.5 Add the sync status pill and popover on `SyncService` (pending count, online state, «Sincronizar ahora», admin link to Conflictos). Verify the pending, offline and sync-from-indicator scenarios, with a Contribuidor using only stock and favorite commands.
- [x] 4.6 Build the mobile bottom tabs (Inicio, Cajas, Escanear, Lotes, Más) with safe-area inset, plus the `/app/more` hub rendered from the navigation config. Verify the Más and Escanear scenarios and the no-overflow check at 320 px and 390 px.
- [x] 4.7 Add the batch and trash count badges. Verify that they update after a trash and restore round trip in e2e.

## 5. Developer configuration

- [x] 5.1 Give `angular.json` a real `development` configuration (`optimization: false`, `sourceMap: true`, `extractLicenses: false`). Verify that `ng serve` registers no Service Worker and produces no NG05604 or 404 console errors, and that the production build still emits `ngsw.json`.

## 6. Integration verification

- [x] 6.1 Bump the frontend minor version (0.4.0) in `package.json`, `package-lock.json` and `ngsw-config.json`. Verify that `npm run test:release-version` passes.
- [x] 6.2 Run the frontend unit suite, the build, the e2e suite on all profiles, `openspec validate --all --strict` and `git diff --check`. Do one manual pass against the real local stack (backend and Postgres) covering login, warehouse switch, sync and logout, and review the full diff.

## Workflow follow-up

- Release 0.4.0 through the existing process after approval; this change does not publish or deploy.
- Archive this change once verified. The screen changes build on it.
