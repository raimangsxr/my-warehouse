# Tasks

## 1. Borradores y contratos

- [x] 1.1 Verificar que `add-medication-boxes` está implementado y archivado antes de aplicar este change; comprobar que API y migración de cajas físicas están disponibles.
- [x] 1.2 Añadir persistencia y contratos de cajas físicas propuestas por borrador de medicamento, con cantidad derivada y validación de `MM/AAAA` y contenido; verificar migración y pruebas API de altas, ediciones, reducción y aislamiento por almacén.
- [x] 1.3 Exponer completitud y tipo de destino en respuestas de lote/borrador sin alterar lotes normales; verificar pruebas de serialización y de procesamiento IA que no sobrescribe filas editadas.

## 2. Confirmación segura

- [x] 2.1 Habilitar destinos `medication` en creación y confirmación de lotes, revalidando caja y membresía; verificar rechazo sin mutaciones para destinos eliminados, ajenos o datos incompletos.
- [x] 2.2 Crear artículo, cajas físicas, movimiento, actividad y sync por borrador completo usando la operación transaccional del primer change; verificar en PostgreSQL stock igual a cajas disponibles, fechas diferentes, guardado parcial, reintentos y concurrencia.
- [x] 2.3 Rechazar `quantity` numérico en borradores de medicamentos ya guardados y conservar el ajuste de borradores normales; verificar API directa y ausencia de cambios parciales en el ledger.
- [x] 2.4 Verificar gestión de foto temporal ante éxito y fallo de confirmación, sin referencias rotas ni pérdida de fotos de otros borradores.

## 3. Revisión en frontend

- [x] 3.1 Permitir elegir cajas de medicamentos como destino y editar filas de caducidad/contenido por borrador; verificar componente y servicio para meses inválidos, cantidad variable y datos conservados en refrescos.
- [x] 3.2 Mostrar guardabilidad y guardado parcial según borradores completos, incluidos borradores identificados por IA pero pendientes de metadatos; verificar contadores, estados y pruebas de componente.
- [x] 3.3 Sustituir en borradores de medicamentos guardados el ajuste numérico por enlace al artículo; verificar navegación y que lotes normales conservan su stepper.

## 4. Integración y cierre técnico

- [x] 4.1 Ejecutar escenarios de la delta spec y pruebas de integración backend/PostgreSQL y frontend con lotes normales y de medicamentos, sin skips de pruebas críticas; corregir fallos y registrar resultados reales.
- [x] 4.2 Revisar el diff completo y ejecutar gates locales aplicables de `.github/workflows/pr-quality-gates.yml`, incluidos build, Ruff, `openspec validate --all --strict` y `git diff --check`; verificar autorización, aislamiento y compatibilidad.

## Workflow follow-up

- Sincronizar la delta spec y archivar este change cuando todos los escenarios y gates estén verificados.
