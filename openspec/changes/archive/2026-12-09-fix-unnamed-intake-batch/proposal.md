# Proposal

## Why

When an intake batch has no user-provided name, the list and detail views expose the first eight characters of its technical ID as its title. Replace that fallback with a neutral Spanish label so the interface presents a useful title without exposing an internal identifier.

## What Changes

- Keep showing a batch's provided name; use `Lote sin nombre` when the name is absent or blank.
- Apply the same fallback in the batch list, batch detail, and any confirmation text that reuses the batch title.
- Keep the batch ID for routing and API operations; change only its user-facing title.
- Do not add a UI translation framework or change API or stored batch data. The current frontend UI is Spanish-only.

The legacy feature `specs/archive/009-show-batch-box/spec.md` describes a generated ID-based title for unnamed batches. This change supersedes that presentation behavior; the archived record remains untouched. The in-progress baseline at `openspec/changes/migrate-legacy-sdd-baseline/specs/ai-and-intake/spec.md` already covers intake batches but does not define the unnamed-title fallback. Reconcile this delta with that baseline before implementation is archived into the main specs.

## Capabilities

### New Capabilities

- `ai-and-intake`: Define the visible title for unnamed intake batches.

### Modified Capabilities

None. `openspec/specs/` currently has no canonical capabilities; the matching intake capability is still part of the in-progress baseline migration.

## Impact

- Frontend display logic in `frontend/src/app/items/intake-batches.component.ts` and `frontend/src/app/items/item-intake-batch.component.ts`.
- Frontend component tests for the list and detail title behavior.
- No API, persistence, dependency, or deployment changes. Existing batch IDs remain unchanged and continue to identify routes and operations.
- Before implementation/archive, merge this behavior with the `ai-and-intake` baseline being drafted by `migrate-legacy-sdd-baseline`; do not rewrite the archived 009 record.
