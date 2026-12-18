# Spec Delta

## ADDED Requirements

### Requirement: Caducidad próxima visible en listados
Las tarjetas, filas y la vista de lista de un medicamento con stock SHALL mostrar su caducidad próxima `MM/AAAA` con un estado según el mes actual: caducado, caduca este mes, caduca el mes que viene o vigente. El estado SHALL comunicarse con texto además del color y no SHALL ocultar ni desplazar el control de stock.

#### Scenario: Medicamento caducado
- **GIVEN** el mes actual es `05/2027` y un medicamento tiene como caducidad próxima `03/2027`
- **WHEN** un miembro lo ve en Inicio o en el contenido de una caja
- **THEN** su tarjeta o fila muestra «Caducado · 03/2027» con tono de peligro.

#### Scenario: Caduca este mes o el siguiente
- **GIVEN** el mes actual es `05/2027`
- **WHEN** un medicamento tiene como caducidad próxima `05/2027` o `06/2027`
- **THEN** se muestra «Caduca este mes · 05/2027» o «Caduca el mes que viene · 06/2027» con tono de advertencia.

#### Scenario: Caducidad vigente
- **GIVEN** el mes actual es `05/2027`
- **WHEN** la caducidad próxima es `07/2027` o posterior
- **THEN** se muestra «Caduca 07/2027» con tono neutro.

#### Scenario: Sin stock o artículo normal
- **WHEN** se muestra un medicamento con stock cero o un artículo normal
- **THEN** no aparece ninguna insignia de caducidad.

#### Scenario: Insignia en móvil compacto
- **GIVEN** una pantalla de 320×640
- **WHEN** se muestra un medicamento con nombre largo y caducidad próxima
- **THEN** la insignia, el nombre y el stepper son visibles y utilizables sin solaparse ni causar desplazamiento horizontal.

### Requirement: Entrada de caducidad de caja física
Toda entrada de la caducidad de una caja física SHALL ser un único campo `MM/AAAA` con máscara que inserta la barra tras el mes y ofrece teclado numérico en móvil. SHALL aceptar solo meses 01–12 y años desde el anterior hasta diez años después del actual, y SHALL avisar, sin impedir el guardado, cuando el mes ya ha pasado.

#### Scenario: Escritura guiada
- **WHEN** un miembro escribe `0`, `3`, `2`, `0`, `2`, `7` en el campo
- **THEN** el campo muestra sucesivamente `0`, `03/`, `03/2`, `03/20`, `03/202` y `03/2027`.

#### Scenario: Mes de un dígito
- **WHEN** un miembro escribe primero un dígito del 2 al 9
- **THEN** el campo lo interpreta como mes con cero inicial y muestra, por ejemplo, `04/`.

#### Scenario: Borrar la barra
- **WHEN** el campo muestra `03/` y el miembro pulsa borrar
- **THEN** se elimina la barra junto con el último dígito del mes y queda `0`.

#### Scenario: Pegar una fecha
- **WHEN** un miembro pega `3/2027` o `032027`
- **THEN** el campo muestra `03/2027`.

#### Scenario: Fecha fuera de rango o incompleta
- **GIVEN** el año actual es 2027
- **WHEN** el miembro introduce `13/2027`, `03/2025`, `03/2038` o una fecha incompleta
- **THEN** el campo indica el error concreto y no puede confirmarse la caja física.

#### Scenario: Fecha ya caducada dentro del rango
- **GIVEN** el mes actual es `05/2027`
- **WHEN** el miembro introduce `02/2027`
- **THEN** el campo avisa de que esa caja ya ha caducado y permite confirmarla.

#### Scenario: Teclado numérico en móvil
- **WHEN** un miembro enfoca el campo en móvil
- **THEN** el sistema ofrece el teclado numérico.

### Requirement: Selector de nivel de contenido
Toda elección del contenido de una caja física SHALL ofrecer las dos opciones `Mucho` y `Poco` a la vista, como control segmentado con icono de nivel y texto, accesible con ratón, teclado y tacto, sin desplegables.

#### Scenario: Elegir contenido al añadir
- **WHEN** un miembro añade una caja física y pulsa «Poco»
- **THEN** «Poco» queda marcada como seleccionada y la otra opción deja de estarlo.

#### Scenario: Uso con teclado
- **WHEN** un miembro enfoca el selector y usa las flechas
- **THEN** la selección cambia entre `Mucho` y `Poco` y el estado seleccionado se anuncia a tecnologías de asistencia.

## MODIFIED Requirements

### Requirement: Ajustes de medicamentos por caja física
En un medicamento, `+1` SHALL solicitar caducidad y contenido y `−1` SHALL solicitar la selección y confirmación de una caja física disponible; el servidor SHALL aplicar cada acción una sola vez, de forma atómica con stock, actividad y sincronización.

#### Scenario: Añadir caja física
- **WHEN** un miembro pulsa `+1` y confirma caducidad y contenido válidos
- **THEN** se añade una caja física y el stock aumenta en uno.

#### Scenario: Retirar caja física
- **WHEN** un miembro pulsa `−1`, elige una caja física y confirma su retirada
- **THEN** esa caja sale del stock, deja de generar avisos y la operación queda registrada sin pedir motivo.

#### Scenario: Preselección de la caja que caduca antes
- **GIVEN** un medicamento con cajas físicas que caducan en `09/2027`, `03/2027` y `01/2028`
- **WHEN** un miembro pulsa `−1`
- **THEN** el diálogo lista las tres cajas como opciones únicas con su etiqueta «Caja N», caducidad, estado y contenido, con «Caja 1 · 03/2027» preseleccionada, y basta con confirmar para retirarla.

#### Scenario: Carga de cajas al retirar
- **WHEN** un miembro pulsa `−1` y las cajas físicas aún se están consultando
- **THEN** el diálogo se abre de inmediato con un estado de carga y la confirmación permanece deshabilitada hasta que hay una caja seleccionada.

#### Scenario: Error al consultar cajas
- **WHEN** la consulta de cajas físicas falla por red o por error HTTP
- **THEN** el diálogo muestra el error correspondiente, no retira ninguna caja y permite cerrar o reintentar.

#### Scenario: Reintento o selección obsoleta
- **WHEN** se reintenta el mismo comando o la caja elegida ya fue retirada
- **THEN** no se descuenta una segunda unidad ni se retira otra caja.

### Requirement: Detalle y contenido de medicamento
El detalle de un medicamento SHALL mostrar su foto, datos y cajas físicas con caducidad, estado y contenido, y SHALL ofrecer en esa sección el recuento, «Añadir caja», el cambio entre `mucho` y `poco` y «Retirar» en cada caja; el cambio de contenido de una caja existente SHALL hacerse desde ese detalle.

#### Scenario: Cajas ordenadas
- **WHEN** un miembro abre el detalle de un medicamento con varias cajas físicas
- **THEN** ve «Caja 1», «Caja 2» y las siguientes por caducidad ascendente, con un orden estable entre fechas iguales.

#### Scenario: Añadir desde el detalle
- **WHEN** un miembro pulsa «Añadir caja» en la sección de cajas físicas y confirma caducidad y contenido válidos
- **THEN** la nueva caja aparece en su posición por caducidad y el recuento y la caducidad próxima se actualizan.

#### Scenario: Cambio de contenido
- **WHEN** un miembro cambia en el detalle una caja física de `mucho` a `poco`
- **THEN** se actualiza esa caja sin modificar el stock ni las demás.

#### Scenario: Estado de guardado del contenido
- **WHEN** un miembro cambia el contenido de una caja y el guardado está en curso o falla
- **THEN** la propia fila indica que se está guardando y, si falla, restaura el valor anterior e informa del error distinguiendo falta de conexión de error HTTP.

#### Scenario: Agotar desde el detalle
- **WHEN** un miembro retira desde el detalle una caja cuyo contenido se agotó
- **THEN** se ejecuta la misma retirada que desde `−1` y no permanece una caja disponible con estado `agotado`.

#### Scenario: Sin cajas disponibles
- **WHEN** un miembro abre el detalle de un medicamento con stock cero
- **THEN** la sección indica que no hay cajas físicas disponibles y mantiene visible «Añadir caja».

#### Scenario: Detalle en móvil
- **GIVEN** la pantalla de detalle en 390×844 o 320×640
- **WHEN** el miembro consulta, añade, cambia el contenido o retira cajas
- **THEN** cada caja muestra etiqueta, caducidad, estado, contenido y «Retirar» sin recortes, solapamientos ni desplazamiento horizontal, con objetivos táctiles de tamaño suficiente.

### Requirement: Ajuste de stock disponible para todo miembro
El sistema SHALL ofrecer sumar y restar una unidad a cualquier miembro del almacén en las tarjetas, las filas, la vista de lista y el detalle del artículo; en el detalle de un medicamento, sumar y restar SHALL ser «Añadir caja» y «Retirar» de su sección de cajas físicas.

#### Scenario: Contribuidor en vista de lista
- **GIVEN** un Contribuidor en la vista de lista de escritorio
- **WHEN** consulta un artículo con stock
- **THEN** dispone de los botones de sumar y restar una unidad.

#### Scenario: Stock agotado
- **GIVEN** un artículo con stock cero
- **WHEN** se muestra su control de stock
- **THEN** el botón de restar está deshabilitado y el cero se distingue visualmente.

#### Scenario: Control de medicamento
- **WHEN** un miembro usa esos botones en una tarjeta, fila o vista de lista de un medicamento
- **THEN** `+1` abre el diálogo de alta de caja física y `−1` abre el de selección y confirmación de retirada.

#### Scenario: Detalle de medicamento sin stepper
- **WHEN** un miembro abre el detalle de un medicamento
- **THEN** no se muestra el stepper de stock y el recuento de cajas con sus acciones aparece en la sección de cajas físicas.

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
- **WHEN** el miembro pulsa «Añadir caja» o «Retirar» en la sección de cajas físicas del detalle de un medicamento
- **THEN** se solicitan los datos o la confirmación de la caja física y se aplican las mismas reglas que en la lista.
