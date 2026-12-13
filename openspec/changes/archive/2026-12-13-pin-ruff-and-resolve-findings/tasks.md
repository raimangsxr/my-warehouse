# Tasks

## 1. Ruff version and FastAPI marker policy

- [x] 1.1 Pin `ruff==0.17.7` in the backend development dependency and update `backend/uv.lock`; verify `uv sync --project backend --extra dev --locked` succeeds and the installed `ruff --version` is 0.17.7.
- [x] 1.2 Configure only `fastapi.Depends`, `fastapi.Body`, and `fastapi.File` as B008 immutable calls; verify `ruff check backend --select B008` is clean while B008 remains enabled for other calls.

## 2. Resolve the 0.17.7 diagnostics

- [x] 2.1 Apply and review safe fixes for import order, stale `noqa` comments, `__all__` ordering, compatible modernization, branch simplification, and unused unpacked values; verify those rule codes report no findings and confirm Alembic edits do not change migration operations.
- [x] 2.2 Resolve the seven BLE001 findings in PostgreSQL worker tests and the TRY004 finding in LLM response validation without losing exception propagation or changing malformed-response behavior; verify `test_sync_commit_order_postgres.py` and `test_llm_enrichment_json_parsing.py` pass with PostgreSQL integration enabled where required.
- [x] 2.3 Run Ruff 0.17.7 over all of `backend/`; verify `ruff check backend` exits successfully with zero diagnostics and review all affected files.

## 3. Enforce and verify the gate

- [x] 3.1 Add a separate Ruff job to `.github/workflows/pr-quality-gates.yml` that installs `backend[dev]` and runs `ruff check backend`; verify workflow syntax with `actionlint` and confirm the job appears as its own PR check.
- [x] 3.2 Run the full backend suite against PostgreSQL with no critical skips, `openspec validate --all --strict`, and `git diff --check`; review the final diff for unrelated edits and behavior changes.

## Workflow follow-up

- Sync the `pr-quality-gates` delta into the canonical spec and archive this change after all implementation tasks pass; verify the archived change and strict OpenSpec validation.
