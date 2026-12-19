# Spec Delta

## MODIFIED Requirements

### Requirement: Vista rápida de los datos del artículo
El sistema SHALL ofrecer una vista de detalle al activar la foto de un artículo en una tarjeta o fila del inventario. La vista SHALL incluir la foto y los datos útiles disponibles: nombre, descripción, stock actual, ruta de caja, etiquetas, alias y estado de favorito del miembro; SHALL omitir valores ausentes y metadatos técnicos.

#### Scenario: Consultar detalle con hover en escritorio
- **GIVEN** un miembro ve la foto de un artículo en una tarjeta o fila del inventario
- **WHEN** coloca el puntero sobre la foto en escritorio
- **THEN** aparece un panel con la foto y los datos útiles disponibles de ese artículo

#### Scenario: Consultar detalle con tap en móvil o tablet
- **GIVEN** un miembro ve la foto de un artículo en un dispositivo táctil
- **WHEN** toca la foto
- **THEN** se abre un panel modal con la foto y los datos útiles disponibles del artículo, que permanece abierto hasta que lo cierre

#### Scenario: Recorrer el detalle con el puntero
- **GIVEN** el panel se abrió al pasar el puntero sobre la foto y no está fijado
- **WHEN** el puntero se mueve desde la foto al panel
- **THEN** el panel permanece visible

#### Scenario: Cerrar el detalle temporal
- **GIVEN** el panel se abrió al pasar el puntero sobre la foto y no está fijado
- **WHEN** el puntero sale de la foto y del panel
- **THEN** el detalle se cierra

#### Scenario: Fijar el detalle en escritorio
- **GIVEN** el panel se abrió al pasar el puntero sobre la foto
- **WHEN** el miembro activa la foto con un clic
- **THEN** el detalle permanece visible al salir el puntero y se cierra al pulsar Escape o el fondo

#### Scenario: Activar y cerrar el detalle con teclado
- **GIVEN** la foto del artículo tiene el foco del teclado
- **WHEN** el miembro pulsa Enter o Espacio y después Escape
- **THEN** el detalle se abre con la información de ese artículo y Escape lo cierra

#### Scenario: Artículo con campos opcionales ausentes
- **GIVEN** un artículo no tiene descripción, etiquetas o alias
- **WHEN** el miembro abre su detalle
- **THEN** se muestran los campos disponibles sin etiquetas ni espacios vacíos para los datos ausentes

### Requirement: Panel de detalle del articulo con acciones
El sistema SHALL abrir, al activar un artículo del inventario, su detalle con foto, nombre, descripción, ruta de caja navegable, stock ajustable, etiquetas y alias, junto con las acciones Editar, Mover y Papelera.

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

## ADDED Requirements

### Requirement: Artículos sin ubicación física propia
El sistema SHALL ubicar cada artículo únicamente por su caja y ruta de caja, sin un campo de ubicación física propio del artículo, y SHALL ignorar ese campo si lo envía un cliente o una exportación anterior.

#### Scenario: Formulario de artículo
- **WHEN** un miembro crea o edita un artículo en escritorio o móvil
- **THEN** el formulario no ofrece ubicación física y el artículo se guarda con su caja.

#### Scenario: Cliente antiguo envía el campo
- **WHEN** una petición de alta, edición o sync de artículo incluye `physical_location`
- **THEN** el servidor aplica el resto de cambios, ignora ese campo y no lo devuelve en la respuesta.

#### Scenario: Importar una exportación anterior
- **WHEN** un Administrador importa un JSON exportado antes del cambio cuyos artículos incluyen `physical_location`
- **THEN** la importación se completa, ignora ese campo y conserva la ubicación física de las cajas.

#### Scenario: Datos existentes
- **GIVEN** artículos con ubicación física guardada antes del cambio
- **WHEN** se aplica la migración
- **THEN** esos valores se eliminan sin modificar cajas, stock ni el resto de datos del artículo.
