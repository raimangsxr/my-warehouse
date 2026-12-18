# Tasks

## 1. Utilidades compartidas de caducidad

- [x] 1.1 Crear las funciones puras `medicationExpiryStatus(month, year, today)`, `parseNextExpiry("MM/AAAA")`, `formatExpiry` y `compareMedicationBoxes` (año, mes, `created_at`, `id`), con el texto de cada estado según la spec. Verificar con pruebas unitarias de: mes actual, mes siguiente, cambio de año diciembre→enero, caducado, vigente, `next_expiry` nulo y orden estable con fechas iguales.
- [x] 1.2 Sustituir la ordenación duplicada de `medication-box-dialog.ts` y `item-detail-panel.component.ts` por `compareMedicationBoxes`, y verificar que las pruebas existentes de diálogo y panel siguen pasando.

## 2. Componentes de entrada

- [x] 2.1 Crear `mw-expiry-input` (`ControlValueAccessor` y validador) en `frontend/src/app/ui/`, con máscara, cero inicial para el dígito 2–9, borrado de la barra, pegado de `3/2027` y `032027`, `inputmode="numeric"`, rango del año anterior a diez años después y aviso no bloqueante de fecha caducada. Verificar con pruebas unitarias que recorren cada escenario de «Entrada de caducidad de caja física».
- [x] 2.2 Crear `mw-content-level-toggle` (`ControlValueAccessor`, `role="radiogroup"`, flechas, `aria-checked`, iconos de nivel, estado `busy`) y exportarlo en `ui/index.ts`. Verificar con pruebas unitarias de selección con clic, con teclado, el estado deshabilitado y el anuncio del valor seleccionado.

## 3. Insignia de caducidad en listados

- [x] 3.1 Crear un componente de insignia de caducidad sobre `mw-status-badge` y añadirlo a `item-card`, `item-row` e `item-list` solo para medicamentos con stock y `next_expiry`, sin compartir contenedor con el stepper. Verificar con pruebas de componente: los cuatro estados, su ausencia con stock cero y en artículos normales, y que el stepper sigue presente.

## 4. Diálogos de alta y retirada

- [x] 4.1 Rehacer el diálogo de alta con `mw-expiry-input` y `mw-content-level-toggle`: errores, aviso de fecha caducada y confirmación deshabilitada si la fecha no es válida. Verificar con pruebas del diálogo que el resultado emitido es `{ expiry_month, expiry_year, content_level }`.
- [x] 4.2 Rehacer el diálogo de retirada: apertura inmediata con skeleton, carga mediante una función inyectada, lista de radios con «Caja N», caducidad, insignia y contenido, preselección de la primera, estado vacío y error de red o HTTP con «Reintentar». Adaptar `MedicationBoxActionsService.adjustStock` para pasar la carga al diálogo. Verificar con pruebas del diálogo y del servicio: preselección, reintento, que no se envía la retirada tras un error de carga y la distinción entre fallo de red y error HTTP.

## 5. Detalle del medicamento

- [x] 5.1 En `item-detail-panel`, ocultar el stepper en medicamentos y convertir la sección «Cajas físicas» en el control principal. La cabecera muestra el recuento, la caducidad próxima con insignia y «Añadir caja». Cada fila muestra «Caja N», la caducidad con insignia, `mw-content-level-toggle` con su estado de guardado y la reversión si falla, y «Retirar». Hay un estado vacío con «Añadir caja» y una disposición en dos líneas en 420 px o menos. Verificar con pruebas del panel: el alta desde la cabecera emite `medicationStockChanged`, el cambio de contenido revierte si falla, el stepper no aparece en medicamentos y sigue apareciendo en artículos normales.

## 6. Formulario de artículo y borradores de lote

- [x] 6.1 Sustituir los campos de mes y año y el `mat-select` de la «Primera caja física» de `items/item-form.component.ts` por los componentes compartidos. Verificar con las pruebas del formulario que el payload `medication_box` se envía igual y que las fechas fuera de rango bloquean el guardado.
- [x] 6.2 Sustituir en `batches/draft-editor.component.ts` el `<select>` de mes, el número de año y el `<select>` de contenido por los componentes compartidos, emitiendo `month` y `year` a `null` si la fecha no es válida. Verificar con las pruebas del editor de borradores que se conservan las filas al añadir o quitar, que `032027` y «Mucho» completan la caja y que `03/2040` la deja incompleta.

## 7. API simulada y recorridos e2e

- [x] 7.1 Ampliar `frontend/e2e/support/mock-api.ts` con cajas físicas por artículo, los endpoints `GET`, `POST`, `PATCH` y `POST …/remove` de `medication-boxes`, el stock y `next_expiry` recalculados, y fixtures con una caja de medicamentos y un medicamento con varias caducidades (una caducada). Verificar con `npm run e2e:typecheck`.
- [x] 7.2 Añadir `frontend/e2e/journeys/medication.e2e.ts`, sin `skip` en ningún proyecto, que en escritorio (1440×900), móvil (390×844) y móvil compacto (320×640) recorra:
  - la insignia en la tarjeta o fila;
  - el `+1` con la máscara escrita dígito a dígito y el selector «Poco», con stock y orden actualizados;
  - el `−1` con la caja que caduca antes preseleccionada y retirada con una confirmación;
  - el detalle sin stepper, «Añadir caja», el cambio de contenido y «Retirar»;
  - la edición de una caja física en un borrador de lote.

  Comprobar en cada paso que los controles son visibles, no están tapados y no hay desplazamiento horizontal. Verificar con `npm run e2e`.

## 8. Validación final

- [x] 8.1 Ejecutar `npm test` y `npm run build` en `frontend`, `openspec validate --all --strict` y `git diff --check`, y registrar los resultados reales.
- [x] 8.2 Ejecutar las pruebas de backend de medicamentos (`test_medication_box_operations.py`, `test_medication_intake.py`) con `TEST_POSTGRES_URL` para confirmar que el contrato no cambió. Hacer y registrar una verificación manual contra la API real en escritorio y móvil del alta, la retirada preseleccionada y el cambio de contenido.
- [x] 8.3 Revisar el diff completo: accesibilidad de los controles nuevos, que no queden acciones de medicamento encoladas offline, y la distinción entre error de red y error HTTP en los diálogos y el detalle.

## Workflow follow-up

- Antes de archivar, comprobar si `remove-item-physical-location` se archivó ya y reconciliar la delta de «Panel de detalle del articulo con acciones» para conservar ambos cambios.
- Sincronizar las delta specs y archivar el change cuando se cumpla la definición de terminado.
