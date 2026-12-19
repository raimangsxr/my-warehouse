# Tasks

## 1. Backend y datos

- [x] 1.1 Añadir la migración que elimina `items.physical_location` y recalcula `search_document`, con downgrade a columna vacía; verificar upgrade/downgrade en SQLite y PostgreSQL y que cajas, stock y demás campos quedan intactos.
- [x] 1.2 Retirar el campo de modelo, schemas, `items.py`, `boxes.py`, `intake.py`, `warehouses.py` y búsqueda; verificar que las pruebas de búsqueda devuelven los mismos IDs para consultas que no usan ubicación.
- [x] 1.3 Ignorar el campo en sync, resolución de conflictos e importación, y quitarlo de la exportación; verificar con pruebas que un cliente antiguo, un conflicto abierto y una exportación anterior que lo incluyen funcionan y lo ignoran.

## 2. Frontend

- [x] 2.1 Quitar el campo de `item-form`, `item-detail-panel`, `item-detail-preview`, servicios, fixtures y mock e2e, conservando las etiquetas de historial y conflictos; verificar pruebas de componente del formulario y detalle.
- [x] 2.2 Ampliar el recorrido de artículos en `frontend/e2e/journeys/` para crear y editar un artículo y abrir su vista rápida y detalle sin ubicación en 1440×900, 390×844 y 320×640; verificar sin skips que no quedan huecos ni controles tapados.

## 3. Integración y cierre técnico

- [x] 3.1 Ejecutar la migración y una importación de exportación anterior contra PostgreSQL real; registrar resultado.
  - PostgreSQL local: upgrade/downgrade de la migración y `test_legacy_export_imports_on_postgres_with_item_location_ignored`; ambas pruebas pasaron (1 passed cada una). La importación ignoró la ubicación antigua del artículo y conservó la de la caja.
- [x] 3.2 Revisar el diff y ejecutar los gates de `.github/workflows/pr-quality-gates.yml`: backend, integración PostgreSQL sin skips críticos, frontend, e2e, build, Ruff, `openspec validate --all --strict` y `git diff --check`; registrar resultados.
  - Backend e integración PostgreSQL: `TEST_POSTGRES_URL=… uv run --project backend --locked pytest backend/tests` — 202 passed, 0 skipped.
  - Ruff: `uv run --project backend --locked ruff check backend` — pasó.
  - Frontend: `npm --prefix frontend run test -- --configuration=ci` — 80 archivos, 513 passed; `npm --prefix frontend run test:release-version` — 12 passed.
  - Build y E2E: `npm --prefix frontend run e2e` ejecutó typecheck y build correctamente; 419 passed y 28 skips de escenarios condicionados por plataforma ya existentes. El recorrido de alta, edición, vista rápida y detalle del artículo pasó sin skips en desktop (1440×900), mobile (390×844) y compact (320×640).
  - OpenSpec y diff: `openspec validate --all --strict` — 17 passed; `git diff --check` — pasó.

## Workflow follow-up

- Sincronizar las delta specs y archivar el change tras cumplir los criterios de cierre del proyecto.
