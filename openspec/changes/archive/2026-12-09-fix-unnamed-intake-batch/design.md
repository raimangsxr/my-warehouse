# Design

## Context

See `proposal.md` for motivation and `specs/ai-and-intake/spec.md` for the required behavior. The list and detail components each derive a visible title from the optional batch name and currently fall back to `Lote <first eight ID characters>`. Both views use their title in the delete confirmation. The frontend has Spanish UI copy and no UI localization framework. The historical 009 change describes the ID fallback; the current request explicitly replaces that presentation behavior.

## Goals / Non-Goals

**Goals:**

- Make the list, detail, and delete confirmations use the same neutral fallback for missing or whitespace-only names.
- Preserve supplied nonblank names and retain the batch ID for internal navigation and API operations.

**Non-Goals:**

- Add interface language selection, a translation framework, or English UI copy.
- Change batch creation, API responses, stored names, routing, or identifier formats.

## Decisions

- Keep title formatting in the existing list and detail title methods. Replace the ID-based fallback with the Spanish UI label `Lote sin nombre`; no shared localization utility exists, and introducing one for these two display points would expand this focused change.
- Treat a name containing only whitespace as missing. Preserve the original value for any name that contains non-whitespace text.
- Leave IDs available to routes and service calls. Only the displayed fallback changes, including delete confirmations that consume each view's title.
- Keep the archived 009 feature record unchanged. Reconcile the new delta with the `ai-and-intake` capability in `migrate-legacy-sdd-baseline` before applying and archiving this change, since the canonical specs have not yet been established.

## Risks / Trade-offs

- **The two title methods could drift later** → Cover the same named, missing, and whitespace-only cases, including delete confirmations, in both components' tests.
- **The legacy feature expects an ID-based display title** → The new requirement explicitly supersedes that presentation behavior; preserve the historical record and reconcile the active baseline before archiving.
- **The user-facing fallback is Spanish-only** → This matches the current Spanish-only interface; adding UI localization remains out of scope.

## Migration Plan

No data migration or API rollout is needed. Rollback consists of restoring the existing ID fallback in the two title methods. Before archiving, merge the requirement with the `ai-and-intake` baseline so the resulting canonical spec retains both the intake behavior and this title rule.
