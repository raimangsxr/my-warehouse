# Tasks

## 1. Modelo, permisos y división

- [x] 1.1 Añadir modelos y migración reversible de planes y pasos con índice único parcial de plan activo por warehouse; verificar upgrade/downgrade y la unicidad en SQLite y PostgreSQL.
- [x] 1.2 Extraer la rutina de movimiento de `update_item` a un servicio compartido sin cambiar actividad, versión ni change log; verificar que las pruebas existentes de movimiento y sync siguen pasando.
- [x] 1.3 Añadir schemas FastAPI y tipos TypeScript de plan, grupo derivado, paso, confirmación y errores; verificar ejemplos de respuesta contra ambos.
- [x] 1.4 Implementar consulta y cancelación del plan activo con `require_warehouse_administrator`; verificar 403 de Contribuidor, denegación tras perder rol o membresía, 404 entre almacenes y que otro Administrador lo continúa.
- [x] 1.5 Implementar la división idempotente por `request_id`: caja hermana normal, plan y pasos en una transacción, rechazo de subcajas, medicamentos, más de 200 artículos y segundo plan; verificar pruebas de jerarquía, Entrada de mercancías como origen, cancelación previa sin efectos y caja que queda tras cancelar.

## 2. Edición, confirmación, deshacer y conflictos

- [x] 2.1 Implementar exclusión y cambio de destino de pasos pendientes con validación de destino; verificar rechazo de caja actual, Entrada de mercancías, eliminada, medicamentos y otro almacén, y reagrupación.
- [x] 2.2 Implementar la ordenación estable de grupos; verificar con pruebas unitarias de encadenado, desempate y ciclo tras edición manual.
- [x] 2.3 Implementar la confirmación de grupo con bloqueo, comprobación de origen/versión/destino, conflictos parciales, idempotencia por `confirmation_id` y consulta de estado; verificar reintento, artículos desmarcados, stock intacto, actividad y sync en la misma transacción.
- [x] 2.4 Implementar deshacer de la última confirmación con `undo_id` y comprobación por artículo; verificar conflicto parcial, un solo nivel y rechazo con plan cerrado o cancelado.
- [x] 2.5 Implementar resolución de conflictos (omitir, otro destino, aceptar ubicación) y cierre del plan con resumen; verificar transiciones de estado y que solo se cierra sin pendientes.
- [x] 2.6 Añadir pruebas de concurrencia en PostgreSQL con `TEST_POSTGRES_URL`: dos confirmaciones simultáneas del mismo grupo, confirmación frente a movimiento manual y frente a papelera; verificar que se ejecutan sin skips.

## 3. Interfaz en escritorio y móvil

- [x] 3.1 Añadir en Cajas «Organizar» y la tarjeta «Organización en curso» solo para Administradores, y «Dividir caja» en el detalle de caja normal; verificar pruebas de componente por rol, tipo de caja y plan activo.
- [x] 3.2 Implementar el formulario de división con selección de artículos directos, límite y cancelación; verificar pruebas de componente de validación y de que cancelar no llama a la API.
- [x] 3.3 Implementar la guía por grupos con checklist, rutas y códigos cortos, progreso, edición de destinos, conflictos, «Por comprobar», deshacer y resumen final; verificar pruebas de componente de cada estado, incluido distinguir fallo de red de error HTTP.
- [x] 3.4 Integrar el escáner en modo verificación; verificar pruebas de destino correcto, caja equivocada y entrada manual sin cámara.
- [x] 3.5 Implementar los diseños de escritorio (dos columnas) y móvil (una columna, acciones sobre la navegación inferior, flujo normal en 320×640) con foco, anuncios y objetivos táctiles; verificar con pruebas de componente de accesibilidad.
- [x] 3.6 Ampliar `frontend/e2e/support/mock-api.ts` y añadir un recorrido en `frontend/e2e/journeys/` que cubra Cajas → Dividir caja → confirmar grupo → desmarcar → conflicto → verificar QR → deshacer → reanudar → cerrar en 1440×900, 390×844 y 320×640, más un Contribuidor sin acceso; verificar sin skips que ningún control queda tapado, recortado ni provoca desplazamiento horizontal.

## 4. Integración y cierre técnico

- [x] 4.1 Ejecutar una verificación real con API y PostgreSQL de división, confirmación, reintento tras corte de red, deshacer y conflicto; registrar resultado y limitaciones.
- [x] 4.2 Revisar el diff y ejecutar los gates de `.github/workflows/pr-quality-gates.yml`: backend, integración PostgreSQL sin skips críticos, frontend, e2e, build, Ruff, `openspec validate --all --strict` y `git diff --check`; registrar resultados.

## Workflow follow-up

- Sincronizar la delta spec y archivar el change solo tras cumplir los criterios de cierre del proyecto, antes de implementar `suggest-related-item-reorganization`.
