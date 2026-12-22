# Tasks

## 1. Lotes y fotos

- [x] 1.1 Reproducir el bloqueo tras reprocesar por título en la hoja móvil y corregir la causa; bloquear la edición del borrador durante el reprocesado manteniendo desplazamiento y cierre, y continuar el trabajo si se cierra el editor. Verificar con regresiones Playwright que el editor desplaza, bloquea campos, cierra por botón y backdrop, se reabre y refleja espera, éxito, error de guardado o inicio y fallo del trabajo ya iniciado con el editor abierto o cerrado en 390×844 y 320×640, y el panel equivalente en 1440×900.
- [x] 1.2 Separar «Hacer foto» y «Elegir de galería» en la captura de lotes y en `item-photo-capture`, sin `capture` en el selector de galería; verificar con pruebas de componente los atributos y la cola/flujo de análisis, y con Playwright ambas acciones en los tres tamaños.
- [x] 1.3 Implementar el componente común de edición directa de cantidad (botón accesible, edición en línea en escritorio, hoja con teclado numérico en móvil) y usarlo para borradores normales con rango 1–9999 y campo de nota destacada en el borrador; verificar persistencia de 300 unidades, valor inválido y exclusión de medicamentos con pruebas de API/componente y Playwright en los tres tamaños.

## 2. Stock directo

- [x] 2.1 Añadir `POST …/items/{id}/stock/set` con `target_stock`, `expected_stock` y `command_id`, rango 0–9999, 409 con stock vigente y control de idempotencia persistente incluso para diferencia cero; mantener `delta ±1` sin cambios y alinear contratos TS. Verificar con pruebas backend (incluida integración PostgreSQL de concurrencia) 300 unidades, diferencia cero, comando duplicado tras un cambio posterior, conflicto, rechazo de medicamento y rangos.
- [x] 2.2 Usar el componente de edición directa en tarjetas, filas, vista de lista y detalle de artículos normales; tomar el stock esperado al abrir la edición, exigir nueva confirmación tras 409 y encolar ante fallo de conectividad el mismo `command_id` de la petición inicial. Crear conflicto en sync cuando el stock esperado no coincide y el comando no se había aplicado, con Mantener cliente/servidor. Verificar respuesta perdida sin duplicado ni conflicto con pruebas de servicio y sync, y con Playwright en los tres tamaños el acceso desde cada vista, la confirmación, el conflicto online y la cancelación.

## 3. Nota destacada

- [x] 3.1 Añadir `items.highlight_note` (nullable, 40 caracteres) con migración, validación sin saltos de línea, esquemas, tipos TS, alta/edición normal y de medicamento, borradores de lote, exportación/importación compatible, sync, `search_document` y registro de edición en actividad; verificar con pruebas backend y frontend, incluida importación de una exportación anterior y cliente que no envía el campo.
- [x] 3.2 Crear el componente de nota con variante superpuesta (tarjeta, vista rápida, detalle) y en línea (filas de lista y elementos sin foto); verificar creación, edición, borrado, una línea, truncado, ancho limitado, texto accesible y ausencia de solapamiento con pruebas de componente y Playwright en los tres tamaños.

## 4. Búsqueda

- [x] 4.1 Reutilizar normalización, predicado y relevancia de Inicio en `/boxes/{id}/items`, restringidos al subárbol y warehouse, con escape de comodines; añadir nota con puntuaciones 50 y 45 y los mismos desempates en ambas búsquedas. Verificar con pruebas backend términos distribuidos entre nota, nombre y descripción, tildes, alias, tags, ruta, orden incluidos desempates, caracteres especiales y aislamiento, y con Playwright la búsqueda en caja y su estado vacío en los tres tamaños, más la búsqueda por nota en Inicio.

## 5. Integración y cierre técnico

- [x] 5.1 Ejecutar las suites específicas y los gates aplicables de `.github/workflows/pr-quality-gates.yml` (backend, integración PostgreSQL sin skips críticos, frontend, build, Ruff, `openspec validate --all --strict` y `git diff --check`); registrar resultados reales y corregir fallos propios.
- [x] 5.2 Revisar el diff completo (autorización, aislamiento, transacciones, migración, compatibilidad de contratos y cola offline) y recorrer en los tres proyectos Playwright: reprocesado de lote, cámara/galería en lote y alta individual, cantidad de borrador, stock directo en cada vista, nota destacada en cada vista y búsqueda en caja; verificar ausencia de recortes, solapamientos, scroll horizontal y controles tapados.

## Workflow follow-up

- Sincronizar las delta specs y archivar el change solo cuando todas las tareas y escenarios estén verificados.
- Seguir el flujo de PR y quality gates indicado en AGENTS.md cuando se solicite aplicar el change aprobado.
