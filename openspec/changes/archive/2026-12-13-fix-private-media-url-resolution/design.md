# Design

## Context

See [proposal.md](proposal.md) for the motivation. Uploads currently return absolute URLs built from `request.base_url`; the client only rewrites `/media/...` when its origin matches the current page or API. The private endpoint already serves the same warehouse-relative path with authentication and membership checks. Production builds inject the release tag into both `APP_VERSION` and `ngsw.json` through `write-app-version.mjs`.

## Goals / Non-Goals

**Goals:** Resolve private warehouse photo URLs independently of their stored host or protocol; keep external image URLs working; make the next frontend release version visible to the Service Worker.

**Non-Goals:** Rewrite database rows, migrate or copy media files, change private-media authorization, proxy arbitrary external URLs, publish a release, or deploy images.

## Decisions

1. **Identify private media from its path namespace.** Treat a URL as warehouse media when its path follows `/media/{warehouse_id}/...` with a UUID warehouse identifier and the supported private-media path shape. Build the request from `environment.apiBaseUrl` and the path after `/media/`, regardless of source origin. Continue assigning other URLs to the image element unchanged. An origin allowlist was rejected because historical hosts and protocols are not known in advance.
2. **Keep persisted URLs and files intact.** Old uploads and new uploads use the same `/media/{warehouse_id}/...` path convention, so the client can translate both without a database migration. A transferred item keeps its source warehouse path; the request still targets that warehouse's private endpoint and remains subject to membership there. No file copy is added.
3. **Use a patch release version for the PWA update.** Advance the frontend package and checked-in Service Worker version to `0.3.6`. Production builds continue deriving the final `APP_VERSION` and `appData.version` from the release tag, with the existing artifact verifier checking that both match. This gives installed PWAs a new Service Worker version to detect.

## Risks / Trade-offs

- [An external URL could coincidentally use the private `/media/{UUID}/...` namespace] → Require the warehouse UUID and supported media path shape; keep other external URLs unchanged.
- [A database URL may point to a missing file or to a warehouse the member cannot access] → Keep the existing private endpoint's 404 and membership behavior; URL normalization cannot recreate a missing file or grant access.
- [Changing source version metadata alone does not update an installed production PWA] → Build and serve the frontend release tagged `0.3.6`; the existing PWA update flow then detects and applies the new Service Worker.

## Migration Plan

1. After this change is approved and implemented, build the frontend with the next release tag `0.3.6`; verify the served bundle and `ngsw.json` both report that version and the bundle requests private photos through `/api/private-media/`.
2. Publish and deploy the release through the existing release process outside this change. Installed PWAs discover it through the current update check and can apply it from Profile.
3. If rollback is needed, restore the previous frontend release. Database rows and media files remain unchanged.
