# Spec Delta

## MODIFIED Requirements

### Requirement: Acciones masivas y papelera
El sistema SHALL ofrecer operaciones masivas documentadas sobre articulos y permitir gestionar elementos en la papelera segun la membresia.

#### Scenario: Accion masiva
- **WHEN** un usuario selecciona varios articulos en modo lote
- **THEN** puede aplicar las acciones existentes de mover, marcar favoritos o borrar al conjunto.

#### Scenario: Entrar en modo seleccion
- **WHEN** una persona pulsa «Seleccionar» en Inicio, o mantiene pulsado un artículo en móvil
- **THEN** la vista pasa a modo selección, cada artículo muestra su casilla y aparece una barra contextual con el número de seleccionados y las acciones Mover, Favorito, Quitar favorito y Papelera.

#### Scenario: Salir del modo seleccion
- **WHEN** la persona pulsa «Terminar selección» o «Cancelar» en la barra contextual
- **THEN** la selección se vacía y desaparecen las casillas y la barra.

#### Scenario: Enviar seleccion a la papelera con deshacer
- **WHEN** la persona envía los artículos seleccionados a la papelera
- **THEN** los artículos desaparecen de la vista y el aviso ofrece «Deshacer», que los restaura a su caja de origen.

## ADDED Requirements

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
- **WHEN** el miembro pulsa sumar o restar en el detalle
- **THEN** el stock cambia con las mismas reglas de ajuste, cola offline y errores que en la lista.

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

### Requirement: Caja de destino explicita al crear un articulo
El sistema SHALL exigir que la caja de un artículo nuevo se elija expresamente, salvo cuando el alta parte de una caja concreta, sin preseleccionar otra caja por defecto.

#### Scenario: Alta desde Inicio
- **WHEN** una persona abre «Artículo a mano» desde Inicio
- **THEN** el campo de caja aparece vacío y el formulario no permite guardar hasta que elija una caja.

#### Scenario: Alta desde una caja
- **WHEN** una persona crea un artículo desde el detalle de una caja
- **THEN** el formulario muestra esa caja como destino.

### Requirement: Foto del articulo gestionada visualmente
El formulario de artículo SHALL mostrar la foto actual como imagen y permitir subirla, cambiarla, quitarla, indicar una URL externa o rellenar el artículo a partir de una foto, sin mostrar rutas internas de almacenamiento.

#### Scenario: Editar un articulo con foto
- **WHEN** una persona edita un artículo que tiene foto
- **THEN** ve la foto y las acciones Cambiar y Quitar, y no la URL interna de la foto.

#### Scenario: Rellenar con una foto
- **WHEN** una persona elige «Rellenar con una foto» en el formulario
- **THEN** sigue el flujo existente de foto con análisis y vuelve al formulario con los datos sugeridos y la foto subida.

### Requirement: Restaurar solo articulos borrados
El formulario de artículo SHALL ofrecer «Restaurar» únicamente cuando el artículo está en la papelera.

#### Scenario: Articulo activo
- **WHEN** una persona edita un artículo que no está borrado
- **THEN** el formulario no muestra la acción «Restaurar».

#### Scenario: Articulo en papelera
- **WHEN** una persona abre un artículo borrado
- **THEN** el formulario ofrece «Restaurar».
