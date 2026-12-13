# Proposal

## Why

Ruff 0.17.7 reports 251 diagnostics across 60 backend files, but Ruff is not a PR quality gate and the backend dependency range currently permits different versions. Pinning the agreed version, resolving its current findings, and checking it on every PR makes lint results reproducible and prevents the backlog from returning.

## What Changes

- Pin Ruff to 0.17.7 in the backend development dependency and lockfile.
- Resolve the diagnostics produced by `ruff check backend` with Ruff 0.17.7 across application code, migrations, scripts, and tests, without disabling the rules wholesale or changing unrelated behavior.
- Add Ruff validation to the pull request quality workflow and specify the gate in the existing quality-gates capability.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `pr-quality-gates`: Require the pinned Ruff check to pass for pull requests targeting `main`.

## Impact

The backend development dependency and lockfile; Python files under `backend/` flagged by Ruff; `.github/workflows/pr-quality-gates.yml`; and the `pr-quality-gates` OpenSpec capability. No API or database schema change is intended.
