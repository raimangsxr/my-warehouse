# Design

## Context

See proposal.md. `Item.physical_location` is written by `items.py` (create/update/activity), `sync.py` (create/update/conflict resolution), `transfer.py` (export/import), `intake.py` and `warehouses.py` (always `None`), and read by `boxes.py` content listing and `services/search.py`, which feeds `search_document` through the `before_insert/before_update` listener. Pydantic request models use the default `extra="ignore"`, so removing the field already makes old requests ignore it. `Box.physical_location` is independent and stays.

## Goals / Non-Goals

**Goals:** remove the field end to end, keep old clients, sync payloads and exports working, keep search results otherwise identical.

**Non-Goals:** migrating values into descriptions or box locations (owner chose to discard), changing box location, rewriting historical activity metadata.

## Decisions

1. **Migration.** Alembic revision after `20261218_0020`: drop `items.physical_location`, then recompute `search_document` for all items in batches with the same normalisation as `build_search_document` minus the location. Downgrade re-adds the nullable column empty and recomputes; values are not recoverable. Alternative: keep the column hidden, rejected because it keeps stale data and the search term.
2. **Tolerant input.** Remove the field from `ItemCreateRequest`, `ItemUpdateRequest`, `ItemResponse`, `ExportItem`; keep default `extra="ignore"` and stop reading `payload["physical_location"]` for items in sync and import. A regression test sends the field and asserts it is ignored.
3. **Search.** `build_search_document` loses the parameter; `_normalize_search_text(item.physical_location)` in `items.py` relevance scoring is removed. Benchmark fixtures drop location queries.
4. **History compatibility.** Keep the `physical_location` labels in `activity-model.ts` and `conflicts.component.ts` so old activity entries and open conflicts still render; open conflicts resolved with `keep_client` simply skip the unknown field.
5. **Deploy order.** Backend first: new backend ignores the field from cached old PWAs; the old frontend tolerates its absence in responses (it is optional). Then frontend.

## Risks / Trade-offs

- [Irreversible data loss] → accepted by the owner; release notes mention it; no production data is read during development.
- [Search ranking shifts] → only location matches disappear; tests compare result IDs for non-location queries before and after.
- [Old open sync conflicts with the field] → resolution ignores it; covered by a test.

## Migration Plan

Deploy the backend with the migration, then the frontend. Rollback: downgrade recreates an empty column; restore values only from a database backup taken before deploy.
