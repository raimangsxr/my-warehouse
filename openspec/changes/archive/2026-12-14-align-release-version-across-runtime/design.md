# Design

## Context

See `proposal.md` for the motivation. The release workflow already tags both images with `github.event.release.tag_name` and passes it as `APP_VERSION` to the frontend. The frontend build injects it into the bundle and Service Worker metadata and verifies the generated artifacts. The backend image currently receives no application version; `/health` only reports service status. The deployment bump continues to use the existing release-tag artifact.

## Goals / Non-Goals

**Goals:**

- Make the exact GitHub release tag available to the backend process, its diagnostic response, and both images' OCI version labels.
- Validate both built images and their version metadata before pushing release or `latest` tags.
- Preserve existing image tags and deployment bump flow.

**Non-Goals:**

- Updating tracked package versions in `package.json`, `package-lock.json`, or `pyproject.toml` for each release.
- Changing the external `argocd-apps` repository or deployment policy.
- Adding version negotiation to API clients.

## Decisions

1. **Use the GitHub release tag as the only deployed-version input.** Pass the unchanged `github.event.release.tag_name` to frontend and backend builds, image tags, and OCI labels. The backend image makes it available as `APP_VERSION`; local backend runs default to `dev`. Package metadata remains useful for package management and local frontend fallback, but does not determine the version of release images. Updating package files after tagging was rejected because that would create a commit outside the tagged source and another version source to maintain.

2. **Expose backend runtime identity at `GET /version`.** Return a small JSON object with the `version` field and leave `/health` unchanged for existing probes. The endpoint is unauthenticated, like `/health`, and exposes only the release tag. A separate endpoint was chosen over adding fields to `/health` so existing health response consumers retain the same contract.

3. **Stage and validate both images before pushing.** Build both images with the release tag, verify the frontend bundle and `ngsw.json`, start the backend image and check `GET /version`, and inspect both OCI version labels. Push release and `latest` tags only after all checks pass. This avoids publishing one image when a version check for the other image fails. The release-tag artifact and manifest-bump workflow remain unchanged.

4. **Update release checks to validate generated release identity.** Keep the frontend production artifact verifier, add backend route/config coverage, and assert that the release workflow passes the same tag into both builds and labels. Remove test expectations that equate checked-in package defaults or static local manifest tags with a production release tag.

## Risks / Trade-offs

- **The public endpoint reveals the release tag** → Limit its response to the version string; do not include commit metadata, environment variables, or secrets.
- **Staging both images adds build workflow steps and runner storage use** → Reuse the existing Buildx cache and validate the images already built before pushing them.
- **Previously deployed images lack `GET /version`** → Treat the endpoint as available after the first deployment of images built by the updated workflow; rollback naturally restores the older behavior.

## Migration Plan

No database or manifest migration is required. After merging, create the next release normally; the updated workflow builds and validates both images before publishing, then the existing bump workflow updates deployment image references. To roll back, redeploy the previous image tags; no data rollback is involved.
