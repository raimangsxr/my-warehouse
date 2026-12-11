# Design

## Context

See `proposal.md` for motivation and `specs/runtime-and-release/spec.md` for the required behavior. The warehouses component currently has no version footer. The frontend build still generates `APP_VERSION` with a `dev` default and supplies release tags through the Docker build. The PWA service separately tracks installed and pending versions for the Profile screen. The global `.app-page` style already includes bottom safe-area padding; the archived 004 implementation displayed `APP_VERSION` in a muted footer.

## Goals / Non-Goals

**Goals:**

- Show the version compiled into the current frontend bundle at the end of the warehouses screen.
- Keep the label unobtrusive and within the page flow so it cannot cover warehouse actions.

**Non-Goals:**

- Change version generation, Docker build arguments, release workflows, PWA update state, or the Profile screen.
- Add a sticky or fixed footer, API endpoint, or runtime version lookup.

## Decisions

- Bind the footer to the existing `APP_VERSION` constant. This is the build identifier already stamped into the frontend and matches the archived 004 behavior. Do not bind it to `PwaService.currentVersionLabel()`, which represents the PWA update lifecycle and is shown separately in Profile.
- Add a semantic footer after the warehouses content in the existing component template, style it with muted small text, and keep it in normal document flow. Rely on `.app-page`'s existing safe-area padding rather than adding a second bottom inset.
- Leave the version injection path unchanged. The checked-in `dev` default and release tag are already produced by the frontend build workflow.
- Keep the archived 004 record intact and reconcile the new display requirement with the `runtime-and-release` baseline migration before archiving this change.

## Risks / Trade-offs

- **A footer added to a content-heavy screen could compete with controls on small viewports** → Keep it after the content, never overlay actions, and verify compact layouts.
- **The displayed value could diverge from PWA update status** → This is intentional: it identifies the current bundle build; PWA update details remain in Profile.

## Migration Plan

No data, API, or release migration is needed. Rollback is limited to removing the footer and its display test. Before archiving, merge the requirement with the `runtime-and-release` baseline so the canonical spec covers both build-time version injection and its display.
