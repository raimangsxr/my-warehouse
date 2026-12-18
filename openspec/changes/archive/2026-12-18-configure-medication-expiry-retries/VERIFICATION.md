# Verificación

Fecha: 2026-12-18

## Gates locales

- Backend (desde `backend/`): `TEST_POSTGRES_URL=postgresql+psycopg://postgres:postgres@127.0.0.1:55432/postgres ./.venv/bin/pytest tests -q` — 199 pruebas pasaron y 0 se omitieron. La base fue un contenedor PostgreSQL 16 desechable local; se ejecutaron las pruebas críticas de concurrencia y migraciones.
- Migración del límite (desde `backend/`): `./.venv/bin/pytest tests/test_medication_expiry_retry_migration.py -q` — 1 pasó; conservó la configuración previa, asignó 3 a filas existentes y rechazó valores fuera de 1–10.
- Ruff: `backend/.venv/bin/ruff check backend` — pasó.
- Frontend unitario: `npm --prefix frontend run test -- --configuration=ci` — 479 pruebas en 76 archivos pasaron.
- Versión de release: `npm --prefix frontend run test:release-version` — 12 pasaron y 0 se omitieron.
- Build: `npm --prefix frontend run build` — pasó y verificó los artefactos de release `0.7.0`.
- Tipos E2E: `npm --prefix frontend run e2e:typecheck` — pasó.
- Playwright: `npm --prefix frontend run e2e` — 395 pasaron y 28 se omitieron de forma explícita por estar reservadas a otros viewports o perfiles. El recorrido de configuración del límite pasó en escritorio, móvil y compacto.
- Especificaciones: `openspec validate --specs` — 14 pasaron y 0 fallaron.
- OpenSpec estricto: `openspec validate --all --strict` — después del archivo, 15 pasaron y 0 fallaron.
- Diff: `git diff --check` — pasó.

Playwright mostró avisos de Node sobre `NO_COLOR`/`FORCE_COLOR`; no afectaron los resultados. El backend informó tres avisos deprecados durante la suite. No hubo bloqueos de validación ni skips en las pruebas PostgreSQL críticas.

## Límites

Las pruebas SMTP usan sustitutos controlados y no envían correo a un servidor real. Cubren las excepciones de configuración, conexión, timeout y entrega, y la ausencia de secretos en errores registrados.
