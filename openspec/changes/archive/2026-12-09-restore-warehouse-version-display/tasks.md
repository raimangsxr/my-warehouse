# Tasks

## 1. Warehouses version footer

- [x] 1.1 Restore a muted footer at the end of `warehouses.component.ts` using the existing `APP_VERSION` constant and page-flow layout; extend `warehouses.component.spec.ts` to assert `Versión {APP_VERSION}` renders, and verify the component spec passes.

## 2. Release and compact-layout verification

- [x] 2.1 Build the frontend with a release value such as `APP_VERSION=1.2.3` and verify `/app/warehouses` displays `Versión 1.2.3`; inspect a compact viewport to confirm the footer respects the bottom safe area and does not overlap actions.

## Workflow follow-up

- Reconcile the `runtime-and-release` delta with `migrate-legacy-sdd-baseline` before implementation/archive; preserve the archived 004 record unchanged.
