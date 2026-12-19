# Resultados de verificación

Verificado el 19 de diciembre de 2026 en el entorno local.

## Integración real con PostgreSQL

- PostgreSQL 16 corrió en un contenedor local efímero. La prueba crea y elimina una base aislada para el caso.
- La aplicación FastAPI real se invocó con `TestClient`; no se usó el mock de frontend ni una API desplegada.
- `GET /suggestions` encontró el grupo de pintura y brocha en 20 artículos activos.
- `POST /plans` creó dos pasos pendientes. Ambos artículos conservaron su caja al aceptar.
- La primera confirmación movió el artículo del primer grupo, dejó el otro paso pendiente y reflejó el movimiento en el plan.
- Prueba: `TEST_POSTGRES_URL=postgresql+psycopg://postgres:postgres@localhost:55432/postgres .venv/bin/python -m pytest -q tests/test_reorganization_api_postgres.py::test_real_api_accepts_suggestion_and_confirms_its_first_group` — 1 aprobada.

## Gates

| Comprobación | Resultado |
| --- | --- |
| Backend con PostgreSQL (`pytest -q tests`) | 239 aprobadas, 0 omitidas |
| Tests frontend CI | 539 aprobadas |
| Release version | 12 aprobadas |
| Build frontend de producción | Aprobado; artefactos de versión 0.7.0 verificados |
| Playwright E2E completo | 434 aprobadas, 28 omitidas por condiciones de proyectos existentes; ningún recorrido de reorganización se omitió |
| Ruff (`ruff check backend`) | Aprobado |
| `openspec validate --all --strict` | 16 elementos aprobados |
| `git diff --check` | Aprobado |

Los recorridos de organización se ejecutaron en escritorio 1440×900, móvil 390×844 y compacto 320×640. Cubren acceso desde Cajas, revisar/excluir/cambiar destino/aceptar y el resultado en la guía, el estado vacío y un plan activo. La suite comprobó desbordamiento horizontal y visibilidad/posición de acciones.

## Limitaciones

- El backend local usa Python 3.13.13; el workflow fija Python 3.12. Node local es 24.18.0; los workflows frontend fijan Node 22. El código pasó en esas versiones locales.
- El caso API/PostgreSQL ejercita la aplicación FastAPI en proceso mediante `TestClient` contra PostgreSQL real; no levanta Uvicorn ni despliega servicios.
- Las 28 omisiones de Playwright pertenecen a escenarios condicionados por proyectos de la matriz; los recorridos de reorganización pasaron en los tres proyectos configurados.
- El benchmark de 5.000 artículos y su p95 local están en `benchmark-results.md`; la cifra mide este equipo y no representa infraestructura de producción.
