# Tasks

## 1. Compatibilidad externa y autorización previa

- [x] 1.1 Inventariar llamadores del repositorio e integraciones conocidas y registrar la revisión externa comunicada por el responsable, junto con cualquier límite de observabilidad. Verificación: la búsqueda local encuentra solo `SyncService`/la pantalla de conflictos como consumidor y el responsable confirma que no hay clientes externos conocidos.
- [x] 1.2 Registrar la decisión go/no-go del responsable del API. Resultado: retirada autorizada tras confirmar que el frontend de my-warehouse es el único consumidor conocido.

**Decisión de compatibilidad (2026-12-11, usuario):** la API solo la consume el frontend de my-warehouse; no existen consumidores externos conocidos. El usuario revisó la compatibilidad y autorizó retirar `merge`. La búsqueda local confirmó que no hay otros llamadores.

## 2. Contrato backend y regresión

- [x] 2.1 Tras superar el gate 1, retirar `merge` de `SyncConflictResolution` y añadir una prueba con Administrador y conflicto abierto que envíe `merge`, compruebe HTTP 422 y confirme que conflicto, entidad, versión y change log no cambian.
- [x] 2.2 Añadir o conservar pruebas API para ambas opciones válidas: `keep_server` cierra el conflicto conservando el servidor y `keep_client` aplica el payload del cliente; suite backend completa (79 passed).
- [x] 2.3 Comprobar el esquema `/openapi.json`: `merge` no aparece en las opciones documentadas y permanecen `keep_server` y `keep_client`; verificar junto a la prueba 422 (5 pruebas en `test_slice7_sync_conflicts.py` pasan).

## 3. Cliente y documentación de compatibilidad

- [x] 3.1 Retirar `merge` de la unión de `SyncService.resolveConflict`, buscar que no queden llamadores y ejecutar los tests/build frontend para confirmar que el cliente conserva las dos opciones válidas (frontend: 42 archivos/226 pruebas; build de producción correcto).
- [x] 3.2 Añadir a `backend/README.md` una nota de compatibilidad que explique el HTTP 422, las dos resoluciones admitidas y la migración necesaria para clientes anteriores; revisar que coincida con OpenAPI y el spec delta.

## Workflow follow-up

- Reconciliar esta delta API con el `offline-and-sync` del change activo `migrate-legacy-sdd-baseline` antes de sincronizar o archivar, manteniendo un solo requisito de opciones válidas y el escenario específico HTTP 422.
- Mantener sin cambios la tarea 2.10 de `migrate-legacy-sdd-baseline`; este change no resuelve los placeholders Kubernetes ni completa esa tarea.
