# Tasks

## 1. Nube de etiquetas en Inicio

- [x] 1.1 Limitar la nube de escritorio a dos filas con cálculo adaptable, `+N` exacto y etiqueta activa visible; verificar con pruebas del componente en anchos distintos, etiquetas largas y cambios de tamaño.
- [x] 1.2 Añadir popup compacto con todas las etiquetas ocultas, recuentos, selección, Escape y gestión de foco; verificar con pruebas de interacción y accesibilidad por teclado.
- [x] 1.3 Integrar el componente en Inicio sin alterar la hoja móvil ni el filtrado; verificar escenarios de Inicio en escritorio y móvil.

## 2. Borrado permanente en backend

- [x] 2.1 Añadir migración y modelo de lápida de artículo por warehouse e ID; verificar upgrade/downgrade y restricción de unicidad en PostgreSQL.
- [x] 2.2 Implementar operación de purga con autorización de administrador, bloqueo y comprobación de warehouse y `deleted_at`; verificar 403/404/409, carreras con restauración y ausencia de cambios ante errores.
- [x] 2.3 Desvincular borradores y limpiar favoritos y movimientos preservando la actividad histórica; verificar integridad referencial y aislamiento de warehouse con pruebas de integración.
- [x] 2.4 Publicar la purga a la sincronización e impedir recreación o modificación por comandos offline antiguos; verificar cursores, reenvíos y reproducción desde un cliente atrasado mediante pruebas de integración reales.
- [x] 2.5 Eliminar fotos privadas sin tocar archivos externos ni compartidos y recuperar limpiezas interrumpidas; verificar rollback, referencias compartidas, fallo de filesystem y que la URL purgada no sirve la foto.

## 3. Papelera en frontend

- [x] 3.1 Añadir método tipado del servicio para la purga y mostrar la acción individual y de selección solo al administrador en Artículos; verificar visibilidad por rol y ausencia en Cajas.
- [x] 3.2 Añadir confirmación irreversible, progreso y resultado parcial sin deshacer; verificar cancelación sin petición, éxito, fallos individuales y selección residual en pruebas de la Papelera.

## 4. Integración y cierre

- [x] 4.1 Ejecutar los escenarios de aceptación de ambas delta specs y las pruebas de integración críticas de purga y sincronización sin skips; registrar resultados reales.
- [x] 4.2 Ejecutar validación final aplicable de backend, frontend, build, Ruff, `openspec validate --all --strict` y `git diff --check` según `.github/workflows/pr-quality-gates.yml`; revisar el diff completo y corregir fallos propios.

## Workflow follow-up

- Sincronizar las delta specs y archivar el change después de completar y verificar todas las tareas.
- Preparar el PR y seguir sus quality gates conforme a `AGENTS.md`.
