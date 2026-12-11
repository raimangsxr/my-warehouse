# Tasks

## 1. Batch list title

- [x] 1.1 Update the list title to preserve a nonblank batch name and show `Lote sin nombre` for null, empty, or whitespace-only names; extend `intake-batches.component.spec.ts` to verify the title omits the technical ID and the delete confirmation uses the fallback.

## 2. Batch detail title

- [x] 2.1 Update the detail title to use the same named/unnamed behavior; extend `item-intake-batch.component.spec.ts` to verify named, missing, empty, and whitespace-only titles, the absence of the technical ID, and the delete confirmation label.

## Workflow follow-up

- Reconcile this `ai-and-intake` delta with `migrate-legacy-sdd-baseline` before implementation/archive; preserve the archived 009 record unchanged.
