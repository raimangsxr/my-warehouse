# Tasks

## 1. Proyección e índices de búsqueda

- [x] 1.1 Crear un benchmark determinista en PostgreSQL 16 con 10.000 artículos y consultas selectivas por los campos acordados; ejecutarlo antes de cambiar la consulta y guardar el p95, IDs y orden de referencia.
- [x] 1.2 Añadir `search_document` nullable y su cálculo normalizado en el ciclo ORM de `Item`; verificar alta y edición por API, sincronización, transferencia, intake y reprocess, incluidos tags y aliases generados.
- [x] 1.3 Añadir la migración idempotente para backfill, índices GIN `pg_trgm`, índice parcial de documentos nulos y protección de escrituras antiguas; verificar `alembic upgrade head` en PostgreSQL 16 vacío y migrado, y comprobar que una escritura antigua deja el documento nulo sin perder resultados.

## 2. Consultas de artículos

- [x] 2.1 Cambiar Home para filtrar candidatos en SQL, unir coincidencias de ruta desde la jerarquía actual y puntuar solo candidatos; verificar con regresiones que IDs, orden, acentos, `ñ`, términos, campos auxiliares, favoritos y stock conservan el comportamiento actual.
- [x] 2.2 Usar el índice trigram funcional para la búsqueda por nombre dentro de una caja sin ampliar sus campos buscables; verificar coincidencias de mayúsculas, consultas cortas, jerarquía recursiva y el plan `EXPLAIN` de PostgreSQL.

## 3. Búsqueda y fotos en el cliente

- [x] 3.1 Sustituir solicitudes de búsqueda desfasadas en Home y detalle de caja manteniendo el debounce de 300 ms; verificar que una respuesta lenta anterior no reemplace los resultados de la consulta más reciente.
- [x] 3.2 Hacer que la directiva espere al viewport para cargar imágenes `loading="lazy"` y limpie el observer/solicitud al cambiar URL o destruirse; verificar que una imagen fuera de pantalla no genera GET y que empieza al acercarse.
- [x] 3.3 Añadir `ETag` y revalidación condicional a media privada; mantener `no-store` en errores y rutas legacy, y comprobar que la membresía se valida antes de responder `304`, que una foto modificada se actualiza y que un miembro retirado recibe denegación.
- [x] 3.4 En Chrome real, verificar que una foto se reutiliza con respuesta condicional `304` al recargar, que la misma URL devuelve `403` tras retirar la membresía y que el evento offline elimina el `blob:` mostrado sin iniciar otra solicitud.

## 4. Integración y cierre técnico

- [x] 4.1 Repetir el benchmark PostgreSQL 16 con 10.000 artículos y 30 mediciones; comparar p95 e IDs/orden con la referencia y guardar los planes `EXPLAIN (ANALYZE, BUFFERS)` en `benchmark-after.json` (a 10.000 filas el plan prefiere secuencial; la sonda de 20.000 filas verifica Bitmap Index Scan GIN).
- [x] 4.2 Ejecutar y registrar backend (119 passed), frontend (266 passed), build, Ruff, migraciones PostgreSQL, `openspec validate --all --strict` y `git diff --check`; todos los gates aplicables pasaron sin skips críticos.

## Workflow follow-up

- Archivar este change después de completar y verificar todas las tareas.
