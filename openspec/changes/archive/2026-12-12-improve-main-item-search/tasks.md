# Tasks

## 1. Busqueda backend

- [x] 1.1 Normalizar consulta y campos buscables para ignorar mayusculas y tildes de vocales, conservar `ñ`, y ampliar la relevancia para que todos los terminos coincidan en titulo y/o descripcion; añadir regresiones para `led 40w`, terminos repartidos, tildes y campos existentes, y verificar con `pytest backend/tests/test_slice3_search_tags.py`.

## 2. Ayuda en Home

- [x] 2.1 Actualizar el placeholder para mencionar titulo y descripcion y añadir una asercion en `home.component.spec.ts`; verificar con `npm --prefix frontend run test -- --configuration=ci`.

## 3. Validacion de integracion

- [x] 3.1 Ejecutar `pytest backend/tests`, `npm --prefix frontend run test -- --configuration=ci`, `npm --prefix frontend run build`, `ruff check backend`, `openspec validate --all --strict` y `git diff --check`; confirmar que pasan los escenarios de esta especificacion y que las pruebas criticas de PostgreSQL se ejecutan sin skips silenciosos.

## Workflow follow-up

- Archivar el change cuando la implementacion y sus validaciones esten completas; verificar que la especificacion vigente quede sincronizada.
