# Proposal

## Why

The image-bump workflow also runs after successful `pull_request` validation, although those runs do not upload the `release-tag` artifact it downloads. This makes ordinary PR validation produce a failing downstream action and obscures the result of the actual release checks.

## What Changes

- Run the deployment image-bump job only after a successful `Release Images` run triggered by a GitHub release.
- Keep pull request validation independent from deployment manifest updates.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `runtime-and-release`: require the manifest bump workflow to consume the release artifact only after a successful release event.

## Impact

`.github/workflows/bump-app.yml` and the `runtime-and-release` OpenSpec capability. No API, image build, or deployment manifest format changes.
