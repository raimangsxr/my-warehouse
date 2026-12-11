# Proposal

## Why

La suite frontend no estaba validando aserciones: la ejecución CI fallaba en todos
los archivos cuando el setup intentaba hacer `localStorage.clear()` y los helpers
intentaban hacer `httpMock.verify()`. El bloqueo aparece con el runner Vitest de
Angular 20 bajo Node `v26.8.1`, cuyo global experimental de Web Storage devuelve
`undefined` si no se proporciona `--localstorage-file`. Hay que recuperar una
ejecución fiable sin disfrazar fallos funcionales.

## What Changes

- Configurar `NODE_OPTIONS=--no-experimental-webstorage` en el script `test` de
  `frontend/package.json`, para que el proceso de tests use el storage de jsdom
  sin la interferencia del global experimental de Node.
- Mantener intactos el runner Angular/Vitest, los helpers HTTP, los tests y la
  lógica de negocio; `httpMock` debe volver a resolverse como consecuencia de que
  Angular `TestBed` pueda completar su inicialización.
- Ejecutar `npm run test -- --configuration=ci` desde `frontend/`, clasificar los
  fallos que sobrevivan al harness y ejecutar `npm run build`.
- Actualizar únicamente las filas de `verification-matrix.md` demostradas por la
  nueva ejecución; no convertir evidencia estática o inferida en validación.

## Capabilities

### New Capabilities

Ninguna. Este change es una reparación de tooling del runner y no introduce
comportamiento de producto.

### Modified Capabilities

Ninguna. No cambian requisitos observables, APIs, datos ni controles funcionales.

## Impact

- Configuración del harness: el script `test` de `frontend/package.json`.
- Evidencia documental: el change independiente y las filas efectivamente
  demostradas de `openspec/changes/migrate-legacy-sdd-baseline/verification-matrix.md`.
- No se cambia `frontend/angular.json`, las versiones del lockfile, la lógica de
  negocio, los tests existentes, la gobernanza Orca/Codex ni el lifecycle de
  `migrate-legacy-sdd-baseline`.
- La causa observada es la colisión entre el global experimental de Web Storage
  de Node 26 y el entorno jsdom. `NODE_OPTIONS` desactiva ese global solo para el
  proceso de tests.
