# Spec Delta

## ADDED Requirements

### Requirement: Vista rápida de los datos del artículo
El sistema SHALL ofrecer una vista de detalle al activar la foto de un artículo en una tarjeta o fila del inventario. La vista SHALL incluir la foto y los datos útiles disponibles: nombre, descripción, ubicación física, stock actual, ruta de caja, etiquetas, alias y estado de favorito del miembro; SHALL omitir valores ausentes y metadatos técnicos.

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
- **GIVEN** un artículo no tiene descripción, ubicación física, etiquetas o alias
- **WHEN** el miembro abre su detalle
- **THEN** se muestran los campos disponibles sin etiquetas ni espacios vacíos para los datos ausentes
