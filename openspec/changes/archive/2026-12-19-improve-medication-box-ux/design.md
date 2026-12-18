# Design

## Context

Ver `proposal.md` para la motivación y `specs/` para el comportamiento.

Estado observado del frontend:

- **Listados.** `item-card`, `item-row` e `item-list` reciben `Item.next_expiry` (`"MM/AAAA"` o `null`) y `box_kind`, pero solo pintan el stepper.
- **Alta y retirada.** `MedicationBoxActionsService.adjustStock` decide entre los diálogos de alta y de retirada. Para retirar, consulta primero `GET …/medication-boxes` sin dar ninguna señal y después abre un `mat-select` sin preselección.
- **Detalle.** `item-detail-panel` pinta el stepper y, debajo, la sección de cajas con un `<select>` nativo por caja. La retirada desde ahí usa `ConfirmDialogService`.
- **Entrada de caducidad.** Está duplicada en tres sitios: dos `input type=number` en `medication-box-dialog.ts` y `items/item-form.component.ts`, y un `<select>` de mes más un número de año en `batches/draft-editor.component.ts`. El editor de borradores guarda `expiry_month` y `expiry_year` por separado y nulables, y marca el borrador como incompleto si faltan.
- **Ordenación.** Los criterios `(año, mes, created_at, id)` están duplicados en el diálogo y en el panel.
- **Pruebas.** La API simulada (`e2e/support/mock-api.ts`) no implementa los endpoints `medication-boxes`, y ningún recorrido e2e cubre medicamentos.

La API ya ofrece todo lo necesario: listar, añadir, retirar y cambiar el contenido, con `command_id`. No se modifica.

## Goals / Non-Goals

**Goals:**

- Un único componente de entrada de caducidad y otro de contenido, reutilizados en los cuatro puntos de captura.
- Una única función pura para la clasificación del estado de caducidad y otra para el orden de las cajas, ambas compartidas por los listados, los diálogos y el detalle.
- Conservar la semántica de red actual: las acciones de medicamento requieren conexión, no se encolan offline y distinguen un fallo de conectividad de un error HTTP.

**Non-Goals:**

- Cambiar las validaciones del backend. El rango de −1 a +10 años es una ayuda de captura en el cliente; los datos existentes fuera de ese rango se siguen mostrando y retirando con normalidad.
- Ordenar o filtrar por caducidad.
- Cambiar el stepper de los artículos normales.

## Decisions

### Estado de caducidad calculado en cliente

Función pura `medicationExpiryStatus(month, year, today)`. Devuelve `expired`, `this-month`, `next-month` o `ok` con la misma clasificación mensual que `medication-expiry-notifications`, y su texto se genera desde un único sitio. Usa la fecha local del dispositivo.

*Alternativa:* que el backend devuelva el estado. Implicaría cambiar el contrato y la caché del pull incremental, y el estado caducaría con el paso del mes sin cambios de datos. En cliente siempre corresponde al mes actual del usuario. La posible diferencia con `Europe/Madrid` alrededor de la medianoche del fin de mes es aceptable para una indicación visual.

La insignia reutiliza `mw-status-badge`, que ya anuncia el tono como texto para lectores de pantalla:

| Estado | Tono |
|---|---|
| Caducado | `danger` |
| Caduca este mes o el mes que viene | `warning` |
| Vigente | `neutral` |

En tarjetas va bajo el nombre. En filas y en la vista de lista va junto al nombre y puede pasar a otra línea. En ningún caso comparte contenedor con el stepper, para que no lo desplace.

### Campo `MM/AAAA` como `ControlValueAccessor`

`mw-expiry-input` es un `input type="text"` con `inputmode="numeric"`, `autocomplete="off"`, `maxlength=7` y `placeholder="MM/AAAA"`.

- **Valor del control:** `{ month, year } | null`. Mientras la fecha no está completa y en rango, el valor es `null`.
- **Texto mostrado:** se gestiona internamente y se normaliza en cada `input`:
  - extrae solo los dígitos;
  - si el primero es 2–9, antepone un `0`;
  - tras dos dígitos de mes inserta `/`.
- **Borrado:** si la eliminación deja el texto en `MM/`, quita también la barra y el último dígito del mes, según el escenario de la spec.
- **Validador:** distingue los errores «incompleta», «mes inválido» y «fuera de rango», y expone un aviso no bloqueante de «caducada» para que el contenedor muestre `mat-error` o `mat-hint`.
- **Rango:** se calcula con el año actual en el momento de validar, de `año − 1` a `año + 10`.

*Alternativas descartadas:*

- `input type="month"`: muestra un selector de día y mes según el navegador, no ofrece teclado numérico y su comportamiento en iOS no es controlable.
- Una dependencia de máscaras: añade peso por un caso acotado.

El editor de borradores no usa formularios reactivos. Ahí el componente se conecta con `ngModel` y emite `month` y `year`, o ambos a `null` si el valor no es válido, con lo que el borrador sigue incompleto. Si un borrador llega del servidor con un año fuera de rango, el campo lo muestra con su error.

### Selector segmentado de contenido

`mw-content-level-toggle` es un `ControlValueAccessor` con patrón de grupo de radio (`role="radiogroup"`):

- dos botones con icono de nivel (`battery_full` y `battery_2_bar`, o equivalentes de Material Symbols) y texto;
- flechas para cambiar la selección y `aria-checked` para anunciar la opción elegida;
- objetivos táctiles de `--mw-touch-target`;
- un input `busy`, con el que el detalle muestra en la fila que está guardando y deshabilita el control.

En el detalle, el cambio guarda en cuanto el usuario elige una opción (como hoy) y revierte la selección si el guardado falla.

### Diálogo de retirada

`MedicationBoxDialogService.remove` abre el diálogo de inmediato con un `Promise` o `Observable` de cajas:

- **Mientras carga:** muestra un `mw-skeleton`.
- **Si la carga falla:** muestra el error, distinguiendo falta de conexión de error HTTP, con «Reintentar» y «Cancelar».
- **Con cajas cargadas:** las muestra como lista de radios (`mat-radio-group`) en el orden compartido, con «Caja N», caducidad, insignia de estado y contenido, y la primera preseleccionada.
- **Sin cajas disponibles:** el diálogo lo indica y no ofrece confirmar.

La consulta se traslada del servicio de acciones al diálogo, que recibe una función para cargar las cajas. Así el diálogo controla los estados de carga, error y reintento sin acoplarse al `HttpClient`.

### Detalle del medicamento

Cuando `box_kind === 'medication'`, `item-detail-panel` no pinta el bloque `.mw-detail__stock`.

- **Cabecera de la sección «Cajas físicas»:** recuento, caducidad próxima con insignia y el botón «Añadir caja», que reutiliza el diálogo de alta y `MedicationBoxActionsService.add`.
- **Cada fila:** etiqueta «Caja N», caducidad con insignia, selector segmentado y «Retirar», que conserva la confirmación actual.
- **Disposición:** en 420 px o menos, cada fila pasa a dos líneas, con etiqueta y estado arriba, y contenido y «Retirar» abajo.

Tras añadir o retirar, el panel emite `medicationStockChanged`. Los contenedores que alojan el panel (`item-detail-page` y `home`) ya recargan el artículo con ese evento. La lista local se recarga con el cambio de `item`.

El `+1` y el `−1` de tarjetas, filas y vista de lista siguen entrando por `adjustStock`.

### API simulada y recorridos e2e

`mock-api.ts` mantendrá las cajas físicas por artículo y simulará:

- `GET` para listar;
- `POST` para añadir, con un `+1` de stock;
- `PATCH` para el contenido;
- `POST …/remove` para retirar, con un `−1` de stock;

y recalculará `next_expiry`. Así los recorridos pueden observar el stock, la insignia y el orden en los tres proyectos Playwright. La API simulada no reproduce el bloqueo concurrente ni la idempotencia de `command_id`, que siguen cubiertos por las pruebas de backend existentes (`test_medication_box_operations.py`).

## Risks / Trade-offs

- **[Coordinación con `remove-item-physical-location`]** Ese change también modifica «Panel de detalle del articulo con acciones». Esta delta copia el texto vigente en `main`, con la ubicación física. → Antes de archivar, comprobar cuál se archivó primero y reconciliar la delta para no reintroducir ni perder el cambio del otro.
- **[Reloj del dispositivo incorrecto]** Puede mostrar un estado equivocado o desplazar el rango aceptado. → Es solo una indicación visual y el backend conserva su validación. Los avisos por correo usan el reloj del servidor.
- **[Máscara y teclados móviles]** Algunos teclados Android emiten eventos `input` compuestos. → Normalizar siempre desde `value` (no desde `keydown`), recolocar el cursor al final y probar con escritura y pegado en los proyectos móviles.
- **[Diferencia entre API simulada y real]** → Ejecutar `test_medication_box_operations.py` y el conjunto de medicamentos del backend, y registrar una verificación manual contra la API real en escritorio y móvil.

## Migration Plan

Cambio solo de frontend, sin migraciones. Se despliega con la imagen del frontend. Para revertirlo basta con desplegar la versión anterior; no hay datos nuevos.
