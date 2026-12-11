# Design

## Context

See `proposal.md` for motivation and `specs/offline-and-sync/spec.md` for the added HTTP contract. `SyncConflictResolution` currently includes `merge`; the endpoint treats it as a caller-supplied partial payload, while only `keep_client` falls back to the stored client payload. An empty `merge` payload can therefore resolve the conflict, advance the entity version, and append an empty change. The Angular screen only exposes `keep_server` and `keep_client`, though the service method type also admits `merge`.

The `offline-and-sync` capability currently exists as a delta in the active `migrate-legacy-sdd-baseline` change, not in the canonical `openspec/specs/` inventory. Keep this change's spec delta narrow and coordinate the eventual sync/archive so the canonical capability contains one resolution requirement and this API-specific 422 scenario.

## Goals / Non-Goals

**Goals:**

- Reject `merge` at request validation with HTTP 422 before conflict or entity state can change.
- Keep `keep_server` and `keep_client` API semantics and frontend flow unchanged.
- Make removal contingent on evidence that supported external consumers do not rely on `merge`, or on an explicit migration decision if they do.

**Non-Goals:**

- Add a three-way or automatic merge algorithm.
- Change conflict persistence, payload format, authorization, UI copy, or behavior for either supported resolution.
- Remove `merge` while external use is confirmed or cannot be evaluated.

## Decisions

1. **Reject through the request enum.** Remove `merge` from `SyncConflictResolution`. FastAPI/Pydantic request validation will return HTTP 422 for the unsupported enum value before the endpoint applies a resolution. This keeps invalid requests out of the mutation path. An explicit endpoint branch returning another status was considered but would add code for a validation error already expressed by the schema.
2. **Remove the stale frontend union member.** Restrict `SyncService.resolveConflict` to the two supported values. The component already has those two actions, so no UI change is needed. This makes TypeScript callers agree with the API contract.
3. **Prove rejection is side-effect-free and retain valid behavior.** The API test for `merge` must use an authenticated administrator and an open conflict, assert 422, then verify the conflict remains open, the entity version/data are unchanged, and no new change-log entry exists. Existing or focused regression tests must continue to prove `keep_server` and `keep_client`, including the stored-client-payload fallback.
4. **Use an external-consumer go/no-go gate.** Before code changes, inventory repository callers and integrations, identify API owners/known clients, and inspect production request telemetry/logs for `resolution=merge` over an agreed period. Record sources, timeframe, findings, and owner approval. If any consumer uses `merge`, or usage cannot be assessed, stop before removal and obtain a migration/deprecation decision. A source-only search is not sufficient evidence about deployed clients.
5. **Keep the spec delta additive and narrow.** The active baseline already specifies the valid UI options. This change adds only the API rejection contract; it does not copy the baseline's valid-choice requirement. Coordinate capability sync with `migrate-legacy-sdd-baseline` before either change is archived to prevent competing copies of `offline-and-sync`.

## Risks / Trade-offs

- **An external client may still send `merge`** → It will receive HTTP 422 after removal. Require usage evidence and owner approval before implementation; if a consumer is found, pause and plan migration/deprecation.
- **No production telemetry or consumer inventory may be available** → Treat unknown usage as unresolved and do not authorize the breaking change based only on repository search.
- **Regression in a valid resolution could lose intended data** → Keep focused backend tests for both supported values and assert the resulting entity and conflict state.
- **The active baseline and this change share the `offline-and-sync` path** → Keep the delta limited to the API 422 behavior and reconcile it into one canonical spec before archive.

## Migration Plan

1. Complete and record the external-consumer check. Stop if it finds use or cannot establish the absence of use.
2. After authorization, remove the enum value and TypeScript union member, then run the targeted API and frontend checks.
3. Deploy the API change; no database migration is needed. Monitor validation failures for `resolution=merge` after rollout.
4. Rollback by restoring the enum and frontend union member if a supported consumer is discovered. Coordinate the spec delta with the active baseline before archiving.
