# Tasks

## 1. Private media URL resolution

- [x] 1.1 Update the shared photo URL resolver to recognize the warehouse media path independently of host and protocol, route it through `/api/private-media/`, and leave unrelated external URLs unchanged; verify item card, list, and detail rendering.
- [x] 1.2 Add regressions for existing absolute URLs from an old host/protocol, new upload URLs, relative media paths, external catalog URLs, and the absence of direct `/media/` image requests; verify all relevant frontend tests pass.

## 2. PWA release version

- [x] 2.1 Bump the frontend patch version and checked-in Service Worker version from `0.3.5` to `0.3.6`, keeping `package.json`, `package-lock.json`, and `ngsw-config.json` aligned; verify version injection tests pass.
- [x] 2.2 Build the production frontend using release version `0.3.6` and verify the bundle, `APP_VERSION`, and `ngsw.json` all report that version and the bundle contains private-media loading.

## 3. Integration verification

- [x] 3.1 Run the frontend suite and a browser Service Worker update check from `0.3.5` to `0.3.6`; verify the installed app detects the update, applies the new loader, and requests existing private photos only through `/api/private-media/`.
- [x] 3.2 Run `openspec validate --all --strict` and `git diff --check`; review the full diff for unrelated changes.

## Workflow follow-up

- Create and publish release `0.3.6` and update deployment image references through the existing release process after the implementation is approved and ready; this change does not publish or deploy it.
- Archive this OpenSpec change after implementation tasks and acceptance scenarios are verified.
