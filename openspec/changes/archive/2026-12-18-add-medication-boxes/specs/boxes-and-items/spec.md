# Spec Delta

## ADDED Requirements

### Requirement: Tipos y jerarquía de cajas
El sistema SHALL distinguir cajas normales y de medicamentos sin convertir una caja existente de un tipo al otro; una caja de medicamentos SHALL admitir solo subcajas del mismo tipo y la caja de entrada SHALL permanecer normal.

#### Scenario: Estantes de medicamentos
- **WHEN** un miembro crea una caja de medicamentos dentro de otra caja de medicamentos
- **THEN** ambas aparecen en la jerarquía, con los artículos ubicados en su caja concreta.

#### Scenario: Subcaja normal prohibida
- **WHEN** se intenta crear o mover una caja normal bajo una caja de medicamentos
- **THEN** el servidor rechaza la operación sin alterar la jerarquía.

#### Scenario: Cambio de tipo prohibido
- **WHEN** se intenta cambiar el tipo de una caja existente
- **THEN** el servidor rechaza la conversión y conserva sus artículos y subcajas.

#### Scenario: Mover subárbol incompatible
- **WHEN** se intenta mover un subárbol que contiene cajas normales bajo una caja de medicamentos
- **THEN** el servidor rechaza el movimiento completo.

#### Scenario: Caja de entrada sigue normal
- **WHEN** un comando de sincronización intenta crear una caja de entrada de medicamentos
- **THEN** el servidor rechaza el comando y no crea esa caja.

### Requirement: Cajas físicas de un medicamento
Cada artículo ubicado en una caja de medicamentos SHALL agrupar cajas físicas de ese medicamento en esa única ubicación. Cada caja física disponible SHALL tener caducidad `MM/AAAA` válida y contenido `mucho` o `poco`.

#### Scenario: Crear medicamento
- **WHEN** un miembro crea un artículo en una caja de medicamentos con caducidad y contenido iniciales
- **THEN** el artículo tiene una caja física disponible y stock 1.

#### Scenario: Datos obligatorios
- **WHEN** una petición intenta crear una caja física sin mes y año válidos o sin nivel de contenido
- **THEN** el servidor la rechaza sin crear stock parcial.

#### Scenario: Dos ubicaciones
- **WHEN** se guarda el mismo medicamento en dos estantes
- **THEN** cada estante contiene su propio artículo y sus propias cajas físicas.

### Requirement: Stock y caducidad visible de medicamentos
En un medicamento, el stock SHALL ser el número de cajas físicas disponibles y la caducidad visible SHALL ser la más próxima entre ellas; el artículo SHALL persistir con stock cero y sin caducidad visible cuando se retire la última caja.

#### Scenario: Varias caducidades
- **GIVEN** un artículo con cajas físicas que caducan en `09/2027`, `03/2027` y `01/2028`
- **WHEN** se consulta el artículo
- **THEN** muestra stock 3 y caducidad próxima `03/2027`.

#### Scenario: Última caja retirada
- **WHEN** se retira la última caja física de un medicamento
- **THEN** el artículo sigue visible con stock 0 y sin fecha de caducidad.

### Requirement: Ajustes de medicamentos por caja física
En un medicamento, `+1` SHALL solicitar caducidad y contenido y `−1` SHALL solicitar la selección y confirmación de una caja física disponible; el servidor SHALL aplicar cada acción una sola vez, de forma atómica con stock, actividad y sincronización.

#### Scenario: Añadir caja física
- **WHEN** un miembro pulsa `+1` y confirma caducidad y contenido válidos
- **THEN** se añade una caja física y el stock aumenta en uno.

#### Scenario: Retirar caja física
- **WHEN** un miembro pulsa `−1`, elige una caja física y confirma su retirada
- **THEN** esa caja sale del stock, deja de generar avisos y la operación queda registrada sin pedir motivo.

#### Scenario: Reintento o selección obsoleta
- **WHEN** se reintenta el mismo comando o la caja elegida ya fue retirada
- **THEN** no se descuenta una segunda unidad ni se retira otra caja.

### Requirement: Detalle y contenido de medicamento
El detalle de un medicamento SHALL mostrar su foto, datos y cajas físicas con caducidad y contenido, y SHALL permitir cambiar entre `mucho` y `poco` o retirar una caja; el cambio de contenido de una caja existente SHALL hacerse desde ese detalle.

#### Scenario: Cajas ordenadas
- **WHEN** un miembro abre el detalle de un medicamento con varias cajas físicas
- **THEN** ve «Caja 1», «Caja 2» y las siguientes por caducidad ascendente, con un orden estable entre fechas iguales.

#### Scenario: Cambio de contenido
- **WHEN** un miembro cambia en el detalle una caja física de `mucho` a `poco`
- **THEN** se actualiza esa caja sin modificar el stock ni las demás.

#### Scenario: Agotar desde el detalle
- **WHEN** un miembro retira desde el detalle una caja cuyo contenido se agotó
- **THEN** se ejecuta la misma retirada que desde `−1` y no permanece una caja disponible con estado `agotado`.

### Requirement: Movimientos entre tipos de caja
El sistema SHALL permitir mover un artículo entre cajas del mismo tipo y SHALL rechazar movimientos entre cajas normales y de medicamentos, incluidos los movimientos masivos.

#### Scenario: Movimiento permitido
- **WHEN** un miembro mueve un medicamento de un estante de medicamentos a otro
- **THEN** el artículo y todas sus cajas físicas cambian juntos de ubicación.

#### Scenario: Movimiento incompatible
- **WHEN** un miembro intenta mover un artículo entre tipos distintos, individualmente o en lote
- **THEN** el servidor rechaza toda la operación sin mover artículos parcialmente.

## MODIFIED Requirements

### Requirement: Navegacion y recuentos de cajas
El sistema SHALL presentar el arbol de cajas con recuentos recursivos, breadcrumbs y acceso a los articulos contenidos.

#### Scenario: Abrir detalle de caja anidada
- **WHEN** un miembro abre una caja anidada
- **THEN** ve breadcrumbs navegables, busqueda recursiva y acciones con contexto de esa caja.

#### Scenario: Explorador en escritorio
- **WHEN** un miembro abre Cajas en escritorio y selecciona una caja del árbol
- **THEN** el árbol permanece visible junto al detalle de la caja seleccionada, con su ruta, subcajas y artículos.

#### Scenario: Articulos de una caja con descripcion
- **WHEN** un miembro consulta los artículos de una caja
- **THEN** cada artículo muestra su nombre, su descripción o «Sin descripción» si no tiene, la subcaja en la que está y su stock.

#### Scenario: Acciones de caja con texto
- **WHEN** un miembro consulta el detalle de una caja normal
- **THEN** dispone de las acciones etiquetadas Añadir artículo, Nuevo lote en esta caja, Imprimir etiqueta QR, Mover, Renombrar y Papelera, sin un acceso propio de alta por foto individual.

#### Scenario: Caja de medicamentos sin lote
- **WHEN** un miembro consulta el detalle de una caja de medicamentos
- **THEN** puede añadir artículos y subcajas de medicamentos, pero no se ofrece «Nuevo lote en esta caja».

### Requirement: Panel de detalle del articulo con acciones
El sistema SHALL abrir, al activar un artículo del inventario, su detalle con foto, nombre, descripción, ruta de caja navegable, stock ajustable, etiquetas, alias y ubicación física, junto con las acciones Editar, Mover y Papelera.

#### Scenario: Detalle en escritorio
- **GIVEN** un miembro en Inicio en escritorio
- **WHEN** activa una tarjeta con clic, Enter o Espacio
- **THEN** se abre un panel lateral con el detalle del artículo junto a la lista, que se cierra con su botón o con Escape.

#### Scenario: Detalle en movil
- **WHEN** un miembro toca un artículo en Inicio en móvil
- **THEN** se abre la pantalla de detalle con botón de volver a la lista.

#### Scenario: Ajustar stock desde el detalle
- **WHEN** el miembro pulsa sumar o restar en el detalle de un artículo normal
- **THEN** el stock cambia con las mismas reglas de ajuste, cola offline y errores que en la lista.

#### Scenario: Ajustar medicamento desde el detalle
- **WHEN** el miembro pulsa sumar o restar en el detalle de un medicamento
- **THEN** se solicitan los datos o la selección de la caja física y se aplican las mismas reglas que en la lista.

### Requirement: Ajuste de stock disponible para todo miembro
El sistema SHALL ofrecer sumar y restar una unidad a cualquier miembro del almacén en las tarjetas, las filas, la vista de lista y el detalle del artículo.

#### Scenario: Contribuidor en vista de lista
- **GIVEN** un Contribuidor en la vista de lista de escritorio
- **WHEN** consulta un artículo con stock
- **THEN** dispone de los botones de sumar y restar una unidad.

#### Scenario: Stock agotado
- **GIVEN** un artículo con stock cero
- **WHEN** se muestra su control de stock
- **THEN** el botón de restar está deshabilitado y el cero se distingue visualmente.

#### Scenario: Control de medicamento
- **WHEN** un miembro usa esos botones en un medicamento
- **THEN** `+1` abre el diálogo de alta de caja física y `−1` abre el de selección y confirmación de retirada.
