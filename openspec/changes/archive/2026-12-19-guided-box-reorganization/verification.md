# Verificación de integración

## API real con PostgreSQL

El 19 de diciembre de 2026 se ejecutó `backend/tests/test_reorganization_api_postgres.py` contra un clúster PostgreSQL local temporal. La prueba hizo peticiones HTTP a FastAPI con un JWT firmado y las dependencias de autorización reales; solo la sesión de base de datos se redirigió a la base temporal de la prueba.

- La división creó una caja hermana normal y dejó los artículos en su ubicación original.
- Un movimiento manual entre la división y la confirmación produjo un conflicto para ese artículo; el otro se trasladó.
- El reenvío del mismo `confirmation_id` devolvió el resultado guardado y `idempotent_replay=true`; la consulta de estado devolvió los mismos pasos.
- El deshacer devolvió el artículo confirmado a su origen y mantuvo el conflicto manual.
- La base registró los tres eventos `item.moved` esperados: movimiento manual, traslado guiado y deshacer.
- Resultado: 1 prueba pasada, 0 skips.

La pérdida de respuesta se simuló descartando en el cliente de prueba la respuesta de la primera petición confirmada y reenviando el mismo cuerpo e identificador. No se cortó una conexión TCP real; la prueba sí verifica la repetición HTTP contra el estado ya confirmado en PostgreSQL.

## Concurrencia PostgreSQL

El 19 de diciembre de 2026 se ejecutó `backend/tests/test_reorganization_concurrency_postgres.py` con `TEST_POSTGRES_URL` apuntando al clúster PostgreSQL temporal. Pasaron 3 pruebas, sin skips: confirmaciones simultáneas con el mismo identificador, confirmación contra movimiento manual y confirmación contra papelera.

## Gates de calidad

- Backend completo: `TEST_POSTGRES_URL=postgresql+psycopg://postgres@127.0.0.1:55432/postgres backend/.venv/bin/pytest backend/tests -q` — 221 pruebas pasadas, sin skips, 3 avisos, en 84,42 s. Incluye las migraciones, integración HTTP contra PostgreSQL y concurrencia.
- Ruff: `backend/.venv/bin/ruff check backend` — todos los checks pasaron.
- Frontend: `npm --prefix frontend run test -- --configuration=ci` — 82 archivos y 531 pruebas pasaron. Tras el ajuste final del selector de destino, `npm --prefix frontend run test -- --configuration=ci --include=src/app/boxes/reorganization-components.spec.ts` pasó sus 10 pruebas.
- Versión de release: `npm --prefix frontend run test:release-version` — 12 de 12 pruebas pasaron.
- Build de producción: `npm --prefix frontend run build` — pasó después del ajuste final; artefactos de release 0.7.0 con cuatro bundles JavaScript.
- E2E completo: `npm --prefix frontend run e2e` — 425 pasaron y 28 quedaron omitidos por las condiciones de viewport en recorridos existentes de escritorio/móvil. El nuevo recorrido de reorganización no usa `skip` y pasó sus 6 casos en escritorio (1440×900), móvil (390×844) y compacto (320×640). Después del ajuste final se volvió a ejecutar el recorrido y pasaron los 6 casos.
- OpenSpec: después de sincronizar la capacidad nueva, `openspec validate --specs` pasó 15/15 specs y `openspec validate --all --strict` pasó 16/16 items después del archivo.
- Diff: `git diff --cached --check` pasó sobre el conjunto staged completo, incluidos los archivos nuevos; `git diff --check` también pasó con los cambios locales restantes.

El workflow de PR fija Python 3.12, PostgreSQL 16 y Node 22 (22.20 para OpenSpec); el entorno local ejecutó Python 3.13.13, PostgreSQL 18 y Node 24.18.0. Los checks del PR volverán a verificar los gates con las versiones fijadas por GitHub Actions.
