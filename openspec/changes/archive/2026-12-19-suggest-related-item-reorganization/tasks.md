# Tasks

## 1. Motor de sugerencias

- [x] 1.1 Añadir el vocabulario versionado de tareas y la tokenización con normalización de búsqueda y singularización; verificar pruebas unitarias de tildes, plurales y términos comunes.
- [x] 1.2 Implementar puntuación, umbrales de confianza, índice invertido, componentes y recorte a 30 artículos y 10 sugerencias con desempate estable; verificar fixtures de relaciones útiles (pintura/brocha/cinta), señal solo de ubicación, datos insuficientes y estabilidad.
- [x] 1.3 Implementar la selección de destino; verificar pruebas de consolidación, exclusión de Entrada de mercancías, medicamentos y cajas eliminadas.
- [x] 1.4 Añadir un benchmark reproducible con 5.000 artículos en PostgreSQL; verificar p95 < 2 s y registrar el resultado.

## 2. API

- [x] 2.1 Añadir el endpoint de sugerencias con `require_warehouse_administrator`, schemas FastAPI y tipos TypeScript; verificar 403 de Contribuidor, aislamiento entre almacenes y ejemplos de respuesta.
- [x] 2.2 Crear el plan desde una sugerencia aceptada reutilizando la creación de planes de `guided-box-reorganization`; verificar 409 por plan activo y por inventario cambiado, y que ningún artículo se mueve al aceptar.

## 3. Interfaz en escritorio y móvil

- [x] 3.1 Implementar la pantalla de sugerencias con lista, detalle, motivos, confianza, esfuerzo, exclusión, cambio de destino y aceptación, más estados de carga, vacío con Dividir caja y error; verificar pruebas de componente de cada estado y de que descartar no llama a la API.
- [x] 3.2 Implementar los diseños de escritorio (lista y detalle) y móvil (una columna, acciones sobre la navegación inferior, flujo normal en 320×640) con foco y objetivos táctiles; verificar pruebas de componente de accesibilidad.
- [x] 3.3 Ampliar `frontend/e2e/support/mock-api.ts` y añadir un recorrido en `frontend/e2e/journeys/` de Cajas → Organizar → abrir sugerencia → excluir → cambiar destino → aceptar → guía en 1440×900, 390×844 y 320×640, más estado vacío y plan ya activo; verificar sin skips que ningún control queda tapado, recortado ni provoca desplazamiento horizontal.

## 4. Integración y cierre técnico

- [x] 4.1 Ejecutar con API y PostgreSQL reales sugerencias sobre datos de ejemplo, aceptación y primer grupo confirmado; registrar resultado y limitaciones.
- [x] 4.2 Revisar el diff y ejecutar los gates de `.github/workflows/pr-quality-gates.yml`: backend, integración PostgreSQL sin skips críticos, frontend, e2e, build, Ruff, `openspec validate --all --strict` y `git diff --check`; registrar resultados.

## Workflow follow-up

- Implementar solo después de archivar `guided-box-reorganization`; sincronizar la delta spec y archivar tras cumplir los criterios de cierre.
