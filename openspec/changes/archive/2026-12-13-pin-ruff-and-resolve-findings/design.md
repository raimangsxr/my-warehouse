# Design

## Context

See [proposal.md](proposal.md#why). The backend dependency currently accepts `ruff>=0.9.6`, `backend/uv.lock` resolves 0.15.20, and the PR workflow installs backend development dependencies but does not run Ruff. Running the agreed 0.17.7 against the current backend reports 251 diagnostics in 60 files: 155 B008 findings (151 `Depends`, 2 `Body`, 2 `File` calls), 55 I001, 24 RUF100, 7 BLE001, and 10 others.

## Goals / Non-Goals

**Goals:** Make the selected Ruff version identical in local and CI installs; reach a clean `ruff check backend`; report Ruff as a distinct PR check; preserve application behavior, migration history, and integration-test coverage.

**Non-Goals:** Run Ruff's formatter across the repository, change API or database contracts, weaken rules globally, or expand the gate to frontend code.

## Decisions

1. **Pin 0.17.7 in the backend development dependency and lockfile.** The PR workflow already installs `backend[dev]`, so the exact package pin gives CI the same tool version as local development without a second version declaration in YAML. Update `backend/uv.lock` with that pin.

2. **Treat FastAPI parameter marker calls as the narrow B008 exception.** Configure only `fastapi.Depends`, `fastapi.Body`, and `fastapi.File` as immutable calls. The 155 findings are these declarative FastAPI markers, whose values describe dependency or request parsing; preserving the existing signatures avoids a broad rewrite of routes. B008 remains enabled for all other function calls in defaults. Converting every signature to `Annotated` was considered but would create a much larger compatibility-sensitive diff.

3. **Fix the remaining findings individually and preserve meaningful exceptions.** Apply safe fixes for import order, stale `noqa` comments, and compatible modernization rules, then inspect the complete diff. Keep the seven broad catches in the PostgreSQL concurrency test only where they relay worker-thread failures to the test thread, with a code-specific suppression and an adjacent reason. Keep the `ValueError` for malformed external LLM response data with a narrow TRY004 suppression rather than changing the service's error semantics to `TypeError`. Do not run Ruff's unsafe autofixes without reviewing each result.

4. **Add an independent Ruff job to the PR workflow.** Use Python 3.12, install `backend[dev]` so the pinned version comes from project metadata, then run `ruff check backend`. A separate job gives lint failures a distinct status and still runs independently when backend tests fail; the cost is one additional dependency installation.

## Risks / Trade-offs

- [The B008 allowlist could hide a future unsafe use of one of the three FastAPI markers] → Keep the fully qualified allowlist short, document why each marker is safe, and leave all other calls subject to B008.
- [Mechanical fixes touch historical Alembic files and concurrency tests] → Restrict changes to reported diagnostics, review migration operations for semantic changes, and run backend tests with PostgreSQL enabled.
- [New Ruff version exposes diagnostics before the gate is enabled] → Pin the version, clear the full baseline first, then add the CI job in the same change.
- [A suppression could conceal a regression] → Use only code-specific, local suppressions with reasons; retain RUF100 and the full zero-diagnostic check.

## Migration Plan

1. Pin Ruff 0.17.7 and refresh the backend lockfile.
2. Resolve all diagnostics from the pinned baseline, using the narrow FastAPI allowlist and documented local suppressions only where behavior must remain unchanged.
3. Add the separate Ruff job and its OpenSpec quality-gate requirement.
4. Run `ruff check backend`, the backend suite against PostgreSQL without critical skips, `openspec validate --all --strict`, and `git diff --check`; review all touched migrations and tests.
5. If the change must be rolled back, revert the pin, lint cleanup, and CI/spec additions together. No data migration or production rollout is required.
