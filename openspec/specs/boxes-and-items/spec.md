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

### Requirement: Movimientos entre tipos de caja
El sistema SHALL permitir mover un artículo entre cajas del mismo tipo y SHALL rechazar movimientos entre cajas normales y de medicamentos, incluidos los movimientos masivos.

#### Scenario: Movimiento permitido
- **WHEN** un miembro mueve un medicamento de un estante de medicamentos a otro
- **THEN** el artículo y todas sus cajas físicas cambian juntos de ubicación.

#### Scenario: Movimiento incompatible
- **WHEN** un miembro intenta mover un artículo entre tipos distintos, individualmente o en lote
- **THEN** el servidor rechaza toda la operación sin mover artículos parcialmente.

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

### Requirement: Articulos con metadatos y favoritos
El sistema SHALL permitir a los miembros gestionar articulos de una caja con foto opcional, etiquetas, alias y favorito propio de cada usuario.

#### Scenario: Marcar favorito
- **WHEN** un miembro marca un articulo como favorito
- **THEN** esa preferencia se aplica para el miembro sin asumir que todos los usuarios la comparten.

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
- **WHEN** el miembro pulsa «Añadir caja» o «Retirar» en la sección de cajas físicas del detalle de un medicamento
- **THEN** se solicitan los datos o la confirmación de la caja física y se aplican las mismas reglas que en la lista.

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

### Requirement: Encuadre centrado de fotos de artículo
El sistema SHALL centrar las fotos de artículo dentro de sus marcos de miniatura en lista y tarjetas. Cuando la proporción exija recorte para llenar el marco, SHALL repartirlo por igual entre los dos extremos del eje recortado. En la vista de detalle SHALL mostrar la foto completa y centrada, sin recortar contenido.

#### Scenario: Foto vertical en lista de escritorio
- **GIVEN** un artículo con una foto vertical más alta que su miniatura
- **WHEN** un miembro ve la lista de escritorio
- **THEN** la miniatura muestra el centro de la foto y recorta la misma cantidad por arriba y por abajo

#### Scenario: Foto vertical en tarjeta de escritorio
- **GIVEN** un artículo con una foto vertical más alta que su tarjeta
- **WHEN** un miembro ve las tarjetas de escritorio
- **THEN** la foto queda centrada y el recorte superior e inferior es simétrico

#### Scenario: Foto vertical en fila móvil
- **GIVEN** un artículo con una foto vertical más alta que su miniatura
- **WHEN** un miembro ve la fila en móvil normal o compacto
- **THEN** la miniatura queda centrada y el recorte superior e inferior es simétrico

#### Scenario: Foto en detalle del artículo
- **GIVEN** un artículo con una foto vertical
- **WHEN** un miembro abre su detalle en escritorio o móvil
- **THEN** la foto se muestra completa, centrada dentro de su marco y sin cortar el borde inferior

#### Scenario: Foto en vista rápida
- **GIVEN** un artículo con una foto vertical
- **WHEN** un miembro abre la vista rápida desde su miniatura con ratón, teclado o tacto según el dispositivo
- **THEN** la foto se muestra completa y centrada, sin cortar el borde inferior

### Requirement: Restaurar solo articulos borrados
El formulario de artículo SHALL ofrecer «Restaurar» únicamente cuando el artículo está en la papelera.

#### Scenario: Articulo activo
- **WHEN** una persona edita un artículo que no está borrado
- **THEN** el formulario no muestra la acción «Restaurar».

#### Scenario: Articulo en papelera
- **WHEN** una persona abre un artículo borrado
- **THEN** el formulario ofrece «Restaurar».

### Requirement: Etiqueta QR generada sin servicios externos
El sistema SHALL generar el código QR de la etiqueta imprimible de una caja en el propio cliente, sin enviar su token a servicios de terceros. Las etiquetas nuevas SHALL codificar un enlace HTTPS del mismo origen a esa caja.

#### Scenario: Imprimir etiqueta
- **WHEN** un miembro imprime la etiqueta de una caja
- **THEN** la etiqueta muestra el nombre, el código corto y un QR que abre esa caja, y no se realiza ninguna petición a un dominio externo.

#### Scenario: Contenido del QR nuevo
- **WHEN** una persona lee con una cámara externa una etiqueta recién impresa
- **THEN** el QR ofrece abrir un enlace HTTPS del origen de la aplicación hacia esa caja.

#### Scenario: Etiqueta ya impresa
- **WHEN** una persona lee una etiqueta antigua que codifica solo un token
- **THEN** puede identificarla desde Escanear dentro de la aplicación; para abrirla desde la cámara externa debe imprimir una etiqueta nueva.

### Requirement: Ultimos movimientos en el detalle del articulo
El detalle de un artículo SHALL mostrar sus eventos de actividad más recientes como frases legibles, con enlace a la actividad completa filtrada por ese artículo.

#### Scenario: Articulo con movimientos
- **WHEN** un miembro abre el detalle de un artículo con ajustes de stock y un movimiento de caja
- **THEN** ve los últimos eventos de ese artículo, como «Luis lo movió desde Estantería B · ayer», y un enlace «Ver toda la actividad».

#### Scenario: Articulo sin actividad
- **WHEN** el artículo no tiene eventos
- **THEN** el bloque de movimientos no se muestra.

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

### Requirement: Fotos de artículos trasladados
El sistema SHALL servir la foto de un artículo trasladado solo a miembros vigentes de su almacén actual y SHALL dejar de servir sus rutas del almacén de origen en cuanto termina el traslado.

#### Scenario: Vista previa de una foto recién subida
- **WHEN** una persona sube una foto antes de guardarla en un artículo
- **THEN** quien la subió conserva una vista previa temporal y el acceso queda disponible a los miembros del almacén cuando el artículo la referencia.

#### Scenario: URL antigua del origen
- **WHEN** un miembro del origen solicita la URL de foto que tenía un artículo antes del traslado
- **THEN** el servidor no entrega la imagen desde esa URL aunque los bytes antiguos sigan temporalmente en disco.

#### Scenario: Ruta compartida con artículo que permanece en origen
- **WHEN** una foto del artículo trasladado compartía ruta con la de otro artículo que permanece en origen
- **THEN** el artículo que permanece conserva su foto mediante una ruta distinta y la ruta antigua deja de autorizarse al confirmar el traslado.

#### Scenario: Miembro del destino
- **WHEN** un miembro del destino abre el artículo trasladado
- **THEN** ve su foto servida desde el almacén de destino.
