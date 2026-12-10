# Design

## Context

See `proposal.md` for the motivation. El target `my-warehouse:test` usa
`@angular/build:unit-test` 20.3.16 con runner Vitest 3.2.7 y el setup
`src/testing/vitest-setup.ts`; al no configurar browsers, el builder prepara
jsdom 29.1.1. En el runtime efectivo del checkout, Node es 26.8.1 y expone un
getter experimental de `globalThis.localStorage` que devuelve `undefined` si no
se proporciona `--localstorage-file`. Desactivar el Web Storage experimental de
Node al iniciar el proceso de tests permite que jsdom proporcione su propio
storage.

El primer error en el hook compartido impide que Angular complete el ciclo de
TestBed; los `httpMock` indefinidos observados en `flushHttp` son consecuencias
de ese fallo temprano, no una razón para debilitar el helper HTTP.

## Goals / Non-Goals

**Goals:**

- Hacer que el proceso de tests use el Web Storage de jsdom sin el global
  experimental de Node.
- Conservar el aislamiento existente por test (`clear()` en `beforeEach`) y
  permitir que TestBed/`HttpTestingController` se inicialicen normalmente.
- Mantener el arreglo pequeño, portable y sin dependencias nuevas.

**Non-Goals:**

- Cambiar Angular, Vitest, jsdom, Node, el lockfile o la configuración del
  builder.
- Cambiar `configureServiceTest`, `flushHttp`, tests existentes o lógica de
  negocio para ocultar errores.
- Añadir una política de runtime global o modificar la gobernanza de Orca/Codex.

## Decisions

1. **Configurar `NODE_OPTIONS` en el script de tests.** El script `test` de
   `frontend/package.json` establece
   `NODE_OPTIONS=--no-experimental-webstorage` antes de iniciar Angular CLI y
   Vitest. Así Node no instala su global experimental de Web Storage y jsdom
   proporciona el storage que espera el setup. El ajuste queda limitado al
   proceso de tests.

   Alternativas descartadas: pasar `--localstorage-file` (depende del proceso y
   genera estado externo), o modificar `httpMock`/los tests (ocultaría un fallo
   de inicialización y reduciría la fuerza de las aserciones).

2. **No cambiar `angular.json`.** La configuración actual ya selecciona el
   builder Vitest y jsdom; el problema demostrado es el global Web Storage de
   Node 26, no la selección de entorno.

3. **Verificación sobre la suite completa.** Se conserva el comando solicitado
   y se toma como evidencia únicamente el resultado con aserciones ejecutadas:
   número de archivos/tests, fallos funcionales posteriores y build Angular.

## Risks / Trade-offs

- [Una versión futura de Node podría cambiar el soporte de la opción] → Revisar
  el script `test` al actualizar el runtime y conservar la inicialización de
  jsdom como fuente del storage de los tests.
- [El setup limpia `localStorage` y `sessionStorage` antes de cada test] → Se
  conserva ese aislamiento; la opción solo afecta al proceso de tests y no al
  comportamiento de producción.
- [Advertencias del entorno pueden seguir apareciendo] → Se registran como
  warnings si no hacen fallar una aserción; no se silencian ni se convierten en
  controles desactivados.

## Migration Plan

No hay migración de datos ni despliegue. Aplicar el ajuste del script `test`,
ejecutar la suite frontend completa y el build. El rollback es revertir
únicamente el cambio del script en `frontend/package.json`; no requiere
modificar dependencias.
