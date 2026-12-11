# Tareas

## 1. Workflow de Pull Request

- [x] 1.1 Crear `.github/workflows/pr-quality-gates.yml` para `pull_request` hacia `main`, sin filtros de rutas y con permisos de solo lectura; revisar el YAML para confirmar que no referencia secretos, no cambia workflows de release y no modifica protección de ramas.

## 2. Jobs de pruebas y build

- [x] 2.1 Añadir el job `backend-tests` con Python 3.12, instalación `pip install -e "backend[dev]"` y `pytest backend/tests`; verificar en una ejecución de PR que la suite completa, incluidos sus tests existentes de autenticación y autorización, informa su resultado.
- [x] 2.2 Añadir el job `frontend-tests` con Node 22, `npm --prefix frontend ci` y `npm --prefix frontend run test -- --configuration=ci`; verificar que termina la suite completa, incluye los tests existentes de auth y guards y no comprueba un número fijo de tests.
- [x] 2.3 Añadir el job `frontend-build` con Node 22, `npm --prefix frontend ci` y `npm --prefix frontend run build`; verificar que el build aparece como estado independiente en la ejecución del PR.
- [x] 2.4 Comprobar si las herramientas de pruebas ya configuradas producen informes de cobertura y conservarlos como artefacto cuando existan; verificar que la ausencia de cobertura no falla el workflow, no instala proveedores nuevos y no aplica umbrales.

## 3. OpenSpec y verificación integral

- [x] 3.1 Añadir el job `openspec-strict` con Node 22.20 o posterior, instalación de OpenSpec CLI 2.3.0 y `openspec validate --all --strict`; verificar que el estado del job refleja el resultado del validador.
- [x] 3.2 Revisar una ejecución integral de Pull Request y verificar los cuatro jobs, los resultados ante fallos, el funcionamiento con permisos de solo lectura y la ausencia de cambios en workflows de release o reglas de `main`.
