# boxes-and-items Specification

## Purpose

Describe la jerarquia de cajas, la gestion de articulos y favoritos, los movimientos de stock, las operaciones masivas y la papelera.

## Requirements

### Requirement: Jerarquia de cajas y caja de entrada
El sistema SHALL organizar las cajas en una jerarquia navegable y crear una caja de entrada protegida al crear cada warehouse.

#### Scenario: Warehouse nuevo
- **WHEN** se crea un warehouse
- **THEN** el sistema incorpora una caja «Entrada de mercancias» que no puede eliminarse.

#### Scenario: Cambiar jerarquia de cajas
- **WHEN** un miembro edita la posicion de una caja
- **THEN** puede seleccionar su caja padre sin depender de arrastrar y soltar.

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
- **WHEN** un miembro consulta el detalle de una caja
- **THEN** dispone de las acciones etiquetadas Añadir artículo, Nuevo lote en esta caja, Imprimir etiqueta QR, Mover, Renombrar y Papelera, sin un acceso propio de alta por foto individual.

### Requirement: Articulos con metadatos y favoritos
El sistema SHALL permitir a los miembros gestionar articulos de una caja con foto opcional, etiquetas, alias y favorito propio de cada usuario.

#### Scenario: Marcar favorito
- **WHEN** un miembro marca un articulo como favorito
- **THEN** esa preferencia se aplica para el miembro sin asumir que todos los usuarios la comparten.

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

### Requirement: Stock derivado de movimientos
El sistema SHALL calcular las unidades de articulo a partir de movimientos de stock, incluyendo ajustes de una unidad y altas de cantidades por lote.

#### Scenario: Ajuste en la ficha de articulo
- **WHEN** un miembro pulsa aumentar o disminuir stock en una unidad
- **THEN** el sistema registra un ajuste y refleja la cantidad resultante.

#### Scenario: Guardar entrada de lote
- **WHEN** se confirma un draft con una cantidad definida
- **THEN** el stock del articulo refleja el movimiento correspondiente a esa cantidad.

### Requirement: Ajuste de stock atómico y auditable
El sistema SHALL confirmar conjuntamente el movimiento de stock, el evento de actividad y el cambio de sincronización de un ajuste, y SHALL aplicar un `command_id` de ajuste como máximo una vez.

#### Scenario: Ajuste confirmado
- **WHEN** un miembro ajusta stock con un `command_id` nuevo
- **THEN** se guarda exactamente un movimiento, un cambio de sincronización y un evento de actividad correspondientes.

#### Scenario: Fallo al registrar auditoría
- **WHEN** falla la persistencia del cambio de sincronización o del evento de actividad
- **THEN** el movimiento de stock tampoco queda confirmado.

#### Scenario: Reintento del mismo comando
- **WHEN** se reenvía un ajuste ya confirmado con el mismo `command_id`
- **THEN** el stock no cambia de nuevo ni se duplican sus registros.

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

### Requirement: Entrega privada de fotos de warehouse
El sistema SHALL entregar las fotos almacenadas de un warehouse únicamente a usuarios autenticados con membresía vigente en ese warehouse, con independencia de que conozcan la URL.

#### Scenario: Miembro solicita foto
- **GIVEN** una foto almacenada en un warehouse accesible
- **WHEN** un miembro vigente la solicita
- **THEN** obtiene la imagen.

#### Scenario: Usuario ajeno o retirado solicita foto
- **GIVEN** una foto almacenada en un warehouse privado
- **WHEN** una persona sin membresía vigente la solicita, aunque conozca la URL
- **THEN** el servidor deniega el contenido.

#### Scenario: URL histórica de foto
- **GIVEN** un artículo con una URL de foto creada antes de este cambio
- **WHEN** un miembro vigente abre el artículo
- **THEN** puede ver la foto sin migrar el archivo almacenado.

#### Scenario: Cliente carga una URL histórica por la ruta privada
- **GIVEN** un miembro vigente abre un artículo cuya foto usa una URL propia del warehouse bajo `/media/{warehouse_id}/...`
- **WHEN** la tarjeta, fila o vista de detalle carga la foto
- **THEN** el cliente solicita los bytes por `/api/private-media/{warehouse_id}/...` con la sesión vigente, muestra la imagen y no solicita el binario directamente por `/media/...`.

#### Scenario: URL histórica con origen anterior
- **GIVEN** un artículo contiene una URL interna `/media/{warehouse_id}/...` con un host o protocolo distinto al de la aplicación actual
- **WHEN** un miembro vigente carga la foto
- **THEN** el cliente usa la ruta `/api/private-media/{warehouse_id}/...` y muestra la imagen sin solicitar el binario al origen histórico ni a `/media/...`.

#### Scenario: URL externa de imagen
- **GIVEN** un artículo contiene una URL de imagen externa que no identifica media del warehouse
- **WHEN** un miembro carga la foto
- **THEN** el cliente conserva la URL externa.

#### Scenario: Anónimo solicita foto
- **WHEN** una persona sin sesión solicita una foto privada
- **THEN** el servidor deniega el contenido.

#### Scenario: Ruta manipulada o inexistente
- **WHEN** un miembro solicita una ruta que sale del warehouse, una variante ajena o un recurso inexistente
- **THEN** el servidor no entrega ningún archivo.

### Requirement: Límite efectivo en subida individual de fotos
La API SHALL rechazar fotos individuales superiores a 10 MiB sin leer el archivo completo en memoria para decidir el rechazo.

#### Scenario: Foto dentro del límite
- **WHEN** un miembro sube una foto válida de 10 MiB o menos
- **THEN** la API conserva el comportamiento de alta de foto.

#### Scenario: Foto sobre el límite
- **WHEN** un miembro sube una foto superior a 10 MiB
- **THEN** la API la rechaza sin guardar un archivo parcial utilizable.

### Requirement: Revalidación de fotos privadas en caché HTTP
El servidor SHALL permitir que el navegador conserve binarios de fotos privadas en una caché HTTP privada y SHALL revalidar autenticación y membresía vigente antes de reutilizar el contenido, sin servir fotos desde la caché PWA ni cuando no hay conexión.

#### Scenario: Miembro vigente reutiliza una foto sin cambios
- **GIVEN** un miembro vigente solicitó previamente una foto privada que el navegador conservó
- **WHEN** vuelve a solicitarla con un validador coincidente
- **THEN** el servidor confirma la membresía y permite reutilizar los bytes almacenados sin volver a transferir la imagen

#### Scenario: Miembro retirado solicita una foto conservada
- **GIVEN** un usuario que ya no tiene membresía conserva una foto privada
- **WHEN** solicita la foto con un validador que antes era válido
- **THEN** el servidor deniega la solicitud y no autoriza el uso de los bytes almacenados

#### Scenario: Foto modificada en el servidor
- **GIVEN** la foto asociada a una URL conservada cambia en el servidor
- **WHEN** un miembro vigente vuelve a solicitarla
- **THEN** recibe el contenido actualizado y no la versión anterior

#### Scenario: Solicitud sin conexión
- **GIVEN** el navegador conservó una foto privada y no puede contactar al servidor
- **WHEN** una vista intenta cargarla sin conexión
- **THEN** la foto no se muestra desde la caché y la carga indica que el recurso no está disponible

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

### Requirement: Etiqueta QR generada sin servicios externos
El sistema SHALL generar el código QR de la etiqueta imprimible de una caja en el propio cliente, sin enviar su token a servicios de terceros.

#### Scenario: Imprimir etiqueta
- **WHEN** un miembro imprime la etiqueta de una caja
- **THEN** la etiqueta muestra el nombre, el código corto y un QR que abre esa caja, y no se realiza ninguna petición a un dominio externo.

### Requirement: Ultimos movimientos en el detalle del articulo
El detalle de un artículo SHALL mostrar sus eventos de actividad más recientes como frases legibles, con enlace a la actividad completa filtrada por ese artículo.

#### Scenario: Articulo con movimientos
- **WHEN** un miembro abre el detalle de un artículo con ajustes de stock y un movimiento de caja
- **THEN** ve los últimos eventos de ese artículo, como «Luis lo movió desde Estantería B · ayer», y un enlace «Ver toda la actividad».

#### Scenario: Articulo sin actividad
- **WHEN** el artículo no tiene eventos
- **THEN** el bloque de movimientos no se muestra.
