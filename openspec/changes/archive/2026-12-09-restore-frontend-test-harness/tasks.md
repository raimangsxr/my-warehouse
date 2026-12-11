# Tasks

## 1. Restaurar el harness

- [x] 1.1 Configurar el script `test` de `frontend/package.json` con `NODE_OPTIONS=--no-experimental-webstorage`, sin cambiar `frontend/angular.json`, `frontend/src/testing/test-helpers.ts`, dependencias, tests ni lógica de negocio; verificarlo con el test focalizado de `AuthService` (`npm run test -- --configuration=ci --include=src/app/services/auth.service.spec.ts`) y sus 12 aserciones reales.

## 2. Evidencia y regresión

- [x] 2.1 Ejecutar desde `frontend/` `npm run test -- --configuration=ci`, registrar los 42 archivos/222 tests y clasificar cualquier salida de stderr; confirmar que `NODE_OPTIONS` permite inicializar el storage de jsdom y solo considerar fallos funcionales los tests fallidos después de que el harness se inicialice.
- [x] 2.2 Actualizar `openspec/changes/migrate-legacy-sdd-baseline/verification-matrix.md` únicamente para los escenarios con cobertura directa demostrada por los tests ejecutados, sustituyendo el estado de bloqueo del harness y conservando como no validados los escenarios sin aserción específica; verificar que los totales y referencias coincidan con la suite.
- [x] 2.3 Ejecutar desde `frontend/` `npm run build` y conservar la evidencia del build Angular; no archivar `migrate-legacy-sdd-baseline` ni modificar su gobernanza o el lifecycle Orca/Codex.
