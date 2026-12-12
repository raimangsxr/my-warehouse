# Design

## Context

`Release Images` runs for both pull requests and releases. Only its release event runs `build-and-push` and uploads `release-tag`; the downstream workflow currently accepts every successful completion.

## Goals / Non-Goals

**Goals:** Allow the manifest bump job to download the release artifact only from a successful release run.

**Non-Goals:** Change image publication, release validation, artifact contents, or deployment manifests.

## Decisions

Keep the existing `workflow_run` trigger and add both the source event type and successful conclusion to the `open-bump-pr` job condition. This preserves post-release artifact access while preventing successful pull request validations from entering the download step. Creating the artifact for pull request runs or splitting the workflow would add unnecessary behavior.

## Risks / Trade-offs

- [A release event is filtered out if its event name is misspelled] → Confirm the condition uses the GitHub Actions value `release` and cover both release and pull request outcomes in the delta scenarios.
