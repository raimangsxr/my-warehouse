# Spec Delta

## ADDED Requirements

### Requirement: Edición directa de stock normal
El sistema SHALL permitir a cualquier miembro activar el número de stock de un artículo normal para fijar directamente un entero entre 0 y 9999, con la misma interacción en tarjetas, filas, vista de lista y detalle, conservando los botones −/+ y la integridad del ajuste de stock.

#### Scenario: Establecer 300 unidades
- **WHEN** un miembro activa el número de stock en una tarjeta, fila, vista de lista o detalle, en escritorio o móvil, escribe 300 y confirma
- **THEN** el stock pasa a 300 mediante un único ajuste auditable por la diferencia respecto al valor vigente, y la actividad registra el stock resultante.

#### Scenario: Interacción por dispositivo
- **WHEN** se activa el número de stock con ratón, teclado o tacto
- **THEN** en escritorio aparece una edición en línea con Confirmar y Cancelar que admite Enter y Escape, y en móvil una hoja inferior con teclado numérico que no oculta las acciones.

#### Scenario: Cambio concurrente
- **WHEN** el stock cambió en el servidor desde que se abrió la edición
- **THEN** el sistema no aplica la diferencia calculada sobre el valor obsoleto, responde 409 con el valor vigente y exige una nueva confirmación antes de fijar el stock.

#### Scenario: Reintento del mismo comando
- **WHEN** se reenvía una edición directa ya confirmada con el mismo `command_id`
- **THEN** el stock no cambia de nuevo ni se duplican movimientos, cambios de sync o eventos.

#### Scenario: Confirmación sin cambio y respuesta perdida
- **WHEN** una edición directa fija el valor que ya tenía el stock, o se pierde la respuesta de una edición confirmada y se reenvía el mismo `command_id`
- **THEN** el servidor recuerda el comando aunque no haya movimiento y devuelve su resultado sin aplicar de nuevo la intención, aunque el stock haya cambiado después.

#### Scenario: Cantidad inválida o cancelación
- **WHEN** se introduce un número no entero, negativo o mayor que 9999, o se cancela la edición
- **THEN** el stock permanece sin cambios y se indica el rango 0–9999 cuando corresponda.

#### Scenario: Medicamento
- **WHEN** el artículo usa cajas físicas de medicamento
- **THEN** permanece el flujo de ajuste por caja física y no aparece una edición directa incompatible.

### Requirement: Nota destacada del artículo
El sistema SHALL admitir una nota destacada opcional de una sola línea y hasta 40 caracteres en cualquier artículo, tratarla como un dato más del artículo y mostrarla de forma destacada junto a su imagen en tarjetas, filas de lista, vista rápida y detalle.

#### Scenario: Crear y editar nota
- **WHEN** una persona crea o edita un artículo normal o de medicamento, incluido desde un lote, en escritorio o móvil
- **THEN** puede guardar, modificar o borrar la nota destacada y verla tras recargar el artículo.

#### Scenario: Validación
- **WHEN** la nota contiene saltos de línea, supera 40 caracteres o solo tiene espacios
- **THEN** el formulario impide introducir saltos de línea, indica el límite de 40 caracteres y una nota vacía se guarda como ausente.

#### Scenario: Tarjetas, vista rápida y detalle
- **WHEN** un artículo con nota e imagen aparece en una tarjeta, la vista rápida o el detalle, en escritorio o móvil
- **THEN** la nota se superpone a la zona inferior central de la imagen, ocupa una sola línea, limita su ancho por debajo del de la imagen y trunca visualmente el exceso sin perder el texto completo accesible.

#### Scenario: Filas de lista con miniatura
- **WHEN** un artículo con nota aparece en una fila de lista
- **THEN** la nota se muestra como etiqueta resaltada junto al nombre, con el mismo estilo destacado, en una línea truncable que no oculta el nombre ni el control de stock.

#### Scenario: Sin foto o sin nota
- **WHEN** la nota está vacía, o el artículo no tiene imagen
- **THEN** sin nota no aparece insignia ni espacio reservado; con nota y sin imagen se usa la etiqueta junto al nombre.

#### Scenario: Registro de la edición
- **WHEN** se crea, modifica o borra la nota destacada de un artículo
- **THEN** la actividad registra la edición del artículo indicando que cambió la nota destacada, como con el resto de datos.

#### Scenario: Persistencia e intercambio
- **WHEN** se exporta, importa o sincroniza un artículo con nota destacada
- **THEN** la nota se conserva, y las exportaciones y clientes anteriores que no incluyen el campo siguen siendo compatibles.
