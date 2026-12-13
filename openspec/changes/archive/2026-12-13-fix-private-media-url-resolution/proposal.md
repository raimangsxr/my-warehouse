# Proposal

## Why

Warehouse photos are stored under `/media/{warehouse_id}/...`, while the private-media client currently translates only URLs whose origin matches the current page. Existing absolute URLs with a historical host or protocol therefore bypass authentication and hit the intentionally unavailable `/media` route, returning 404; the same can happen to future uploads behind a proxy.

## What Changes

- Route every warehouse-owned photo URL under `/media/{warehouse_id}/...` through the authenticated `/api/private-media/{warehouse_id}/...` endpoint, regardless of the stored URL's host or protocol.
- Preserve existing database values and files, so already stored photos work without a data migration or copying media between warehouses. Keep external catalog URLs on their original host.
- Bump the next frontend patch version to `0.3.6` and ensure the production bundle and Service Worker manifest use that release version, so installed PWAs detect the updated photo loader.

## Capabilities

### New Capabilities

None.

### Modified Capabilities

- `boxes-and-items`: Internal photo URLs with historical origins must load through the authenticated private-media API.
- `runtime-and-release`: A new frontend release must carry its bumped version into the bundle and Service Worker manifest so installed PWAs detect the update.

## Impact

The frontend private-media directive and its item-photo bindings/tests; frontend release version metadata and its verification; the existing private-media API contract. No database or media-file migration is planned. External photo URLs remain external, and importing an item between warehouses will continue to retain its source media URL without copying the file.
