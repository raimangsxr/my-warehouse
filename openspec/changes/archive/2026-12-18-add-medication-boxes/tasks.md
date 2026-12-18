# Tasks

## 1. Modelo y jerarquía

- [x] 1.1 Añadir migración y modelos para `Box.kind`, cajas físicas, configuración y entregas de avisos; verificar upgrade sobre datos existentes y que todas las cajas previas quedan `normal`.
- [x] 1.2 Extender contratos de cajas y validar tipo inmutable, creación y movimientos de subárboles; verificar con pruebas API que un padre `medication` solo acepta hijos `medication` y no altera datos en rechazos.
- [x] 1.3 Mostrar y crear tipos de caja y estantes en Angular sin opción de conversión; verificar navegación, árbol, rutas y pruebas de componente para jerarquías mixtas.

## 2. Cajas físicas y stock

- [x] 2.1 Implementar operaciones atómicas de alta, cambio de contenido y retirada de caja física con aislamiento por almacén, bloqueo e idempotencia; verificar en PostgreSQL stock igual a cajas disponibles, carrera de retiradas y reintento sin doble descuento.
- [x] 2.2 Exigir primera caja física al crear medicamento, calcular caducidad próxima y mantener artículo con stock cero; verificar respuestas API, fechas inválidas, fechas vencidas y ausencia de fecha tras la última retirada.
- [x] 2.3 Impedir el ajuste simple y los movimientos individuales o masivos entre tipos distintos, manteniendo movimientos entre cajas `medication`; verificar API directa y que no hay cambios parciales.
- [x] 2.4 Integrar cajas físicas en papelera, restauración, purga, búsqueda y listado recursivo; verificar que artículos retirados no aparecen como activos ni pierden historial hasta una purga autorizada.

## 3. Sync, intake y transferencia

- [x] 3.1 Publicar cambios de cajas físicas por el registro de sincronización, bloquear comandos simples de medicamento y mantener la cola offline de artículos normales; verificar pull incremental, conflictos y reintentos sin alterar cursores.
- [x] 3.2 Excluir cajas de medicamentos del selector de intake y rechazar creación, redirección y confirmación de lotes incompatibles en API; verificar que un lote no crea artículos ni stock parcial.
- [x] 3.3 Ampliar exportación/importación para tipos, cajas físicas e historial, con lectura del formato antiguo y validación previa de snapshots de medicamentos; verificar round trip y rechazo íntegro de snapshots incompletos.

## 4. Experiencia de medicamentos

- [x] 4.1 Ampliar formulario de artículo para primera caja física y conservar edición de metadatos y foto; verificar validación y pruebas de formulario para cajas normales y de medicamentos.
- [x] 4.2 Conectar `+1/−1` de tarjetas, filas y detalle a diálogos de alta y retirada de caja física; verificar selección por fecha y contenido, confirmación y errores de red sin encolar cambios ficticios.
- [x] 4.3 Mostrar en detalle las cajas disponibles ordenadas como «Caja N», sus fechas y contenido editable, más caducidad próxima y stock cero; verificar fechas iguales, cambio de contenido y retirada desde detalle en móvil y escritorio.

## 5. Avisos y configuración

- [x] 5.1 Implementar configuración mensual por almacén, permisos de Administrador y sección de avisos en Angular; verificar día/hora válidos, valor inicial, aislamiento y aviso cuando falte SMTP.
- [x] 5.2 Implementar clasificación por mes, resumen por miembro vigente y ubicación, y registro de entregas/reintentos; verificar fechas de mes actual/siguiente, recurrencia vencida, retirada, membresía revocada, ausencia de correo vacío y disparos repetidos.
- [x] 5.3 Añadir comando de ejecución backend y manifiesto CronJob con zona horaria común y disparo periódico; verificar localmente selección de almacenes vencidos, cambio de horario y comportamiento alrededor de cambios de hora.

## 6. Integración y cierre técnico

- [x] 6.1 Ejecutar escenarios de aceptación de las cinco delta specs con backend/PostgreSQL y frontend, corregir fallos y registrar resultados reales, incluidos los tests de integración críticos sin skips.
- [x] 6.2 Revisar el diff completo y ejecutar gates locales aplicables de `.github/workflows/pr-quality-gates.yml`: backend, frontend, build, Ruff, `openspec validate --all --strict` y `git diff --check`; verificar autorización, aislamiento, concurrencia, migraciones y compatibilidad.

## Workflow follow-up

- Sincronizar las delta specs y archivar el change solo cuando todos los escenarios y gates estén verificados.
- Planificar en un change independiente la captura de caducidad y contenido por caja física durante la entrada por lotes.
