# search-and-qr Specification

## Purpose

Define la busqueda y el filtrado de articulos, las etiquetas y la identificacion y navegacion a cajas mediante codigos QR y enlaces directos.

## Requirements

### Requirement: Busqueda y filtros de articulos
El sistema SHALL ofrecer busqueda en tiempo real de articulos en Home que ignore mayusculas y tildes en los campos buscables y permita encontrar todos los terminos de una consulta en el titulo y/o la descripcion, aunque aparezcan en distinto orden o repartidos entre ambos campos. Se conservaran las coincidencias existentes por alias, tags y ruta de caja, asi como los filtros visibles para favoritos y stock agotado.

#### Scenario: Busqueda en Home
- **WHEN** una persona escribe una consulta en Home
- **THEN** la busqueda se actualiza de forma diferida, conforme al debounce de 300 ms documentado.

#### Scenario: Encontrar varios terminos separados en el titulo
- **WHEN** una persona busca `led 40w` y existe un articulo cuyo titulo es `Luz Led de 40W y 3000K`
- **THEN** el articulo aparece en los resultados.

#### Scenario: Encontrar terminos repartidos entre titulo y descripcion
- **WHEN** todos los terminos de una consulta aparecen, en cualquier orden, en el titulo y/o la descripcion de un articulo
- **THEN** el articulo aparece en los resultados aunque los terminos no sean contiguos ni esten en el mismo campo.

#### Scenario: Ignorar tildes en los terminos buscados
- **WHEN** una persona busca `cafe` y existe un articulo titulado `Café de Colombia`
- **THEN** el articulo aparece en los resultados.

#### Scenario: Conservar busquedas en otros campos
- **WHEN** una consulta coincide con un alias, tag o ruta de caja de un articulo
- **THEN** el articulo sigue apareciendo en los resultados.

#### Scenario: Filtrar articulos sin stock
- **WHEN** una persona activa el filtro de stock igual a cero
- **THEN** la vista presenta articulos que cumplen ese criterio.

### Requirement: Nube de etiquetas
El sistema SHALL ofrecer una nube de etiquetas ponderada por frecuencia para descubrir articulos.

#### Scenario: Consultar nube de tags
- **WHEN** una persona abre la vista de exploracion de etiquetas
- **THEN** el sistema presenta etiquetas en funcion de su frecuencia de aparicion en los articulos.

#### Scenario: Nube en su propia fila en escritorio
- **WHEN** una persona abre Inicio en escritorio
- **THEN** los filtros (Todos, Favoritos, Sin stock, Con foto) ocupan una fila y la nube de etiquetas otra distinta; las etiquetas visibles ocupan como máximo dos líneas y cada una muestra su número de artículos.

#### Scenario: Etiquetas restantes en escritorio
- **GIVEN** la nube no cabe en dos líneas en el ancho disponible
- **WHEN** una persona consulta Inicio en escritorio
- **THEN** ve un control `+N` dentro de esas dos líneas, donde N es la cantidad exacta de etiquetas ocultas, y al activarlo se abre un popup compacto y desplazable con todas ellas y sus recuentos.

#### Scenario: Cambio del ancho disponible
- **WHEN** cambia el ancho disponible para la nube en escritorio
- **THEN** se recalculan las etiquetas visibles y el contador `+N` sin que la nube supere dos líneas ni se pierda ninguna etiqueta.

#### Scenario: Etiqueta activa oculta
- **GIVEN** la etiqueta que filtra los artículos quedaría entre las ocultas
- **WHEN** se muestra la nube compacta
- **THEN** la etiqueta activa sigue siendo identificable y se puede quitar el filtro sin abrir el popup.

#### Scenario: Acceso mediante teclado al popup
- **WHEN** una persona abre el popup mediante el teclado
- **THEN** puede elegir una etiqueta y cerrarlo con Escape, con foco visible y retorno del foco al control que lo abrió.

#### Scenario: Activar y quitar una etiqueta
- **WHEN** una persona pulsa una etiqueta de la nube y después «Quitar etiqueta»
- **THEN** la lista se filtra por esa única etiqueta, que se resalta, y vuelve a mostrar todos los artículos al quitarla.

#### Scenario: Nube en movil
- **WHEN** una persona pulsa «Etiquetas» en Inicio en móvil
- **THEN** se abre una hoja inferior con la nube completa, sin desplazamiento horizontal, y al elegir una etiqueta la hoja se cierra con el filtro aplicado.

### Requirement: Identificacion de cajas por QR
El sistema SHALL permitir localizar cajas mediante escaneo cuando el navegador lo soporte o entrada manual del codigo corto o token. El escáner integrado SHALL aceptar tanto el token de etiquetas anteriores como el enlace de etiquetas nuevas del mismo origen, sin alterar sus acciones tras identificar la caja.

#### Scenario: Lectura QR no disponible
- **WHEN** el navegador no puede leer automaticamente un QR
- **THEN** la persona puede introducir manualmente el codigo identificador de caja.

#### Scenario: Codigo corto ambiguo
- **WHEN** un codigo corto identifica ambiguamente mas de una caja
- **THEN** la API responde HTTP 409 en lugar de seleccionar arbitrariamente.

#### Scenario: Escaneo interno de etiqueta antigua
- **WHEN** una persona escanea en la pantalla Escanear un QR anterior que contiene solo el token
- **THEN** ve la tarjeta de caja encontrada con sus acciones actuales.

#### Scenario: Escaneo interno de enlace nuevo
- **WHEN** una persona escanea en la pantalla Escanear un QR nuevo con un enlace de caja del mismo origen
- **THEN** ve la misma tarjeta de caja encontrada y puede abrirla o crear un lote allí.

#### Scenario: Enlace externo no reconocido
- **WHEN** el escáner interno recibe una URL ajena o una ruta que no identifica una caja
- **THEN** informa que el QR no es válido y no navega al destino externo.

### Requirement: Continuidad de deep links de QR
El sistema SHALL conservar el destino de un enlace de caja durante el inicio de sesion y, una vez autorizada la persona, abrir el detalle de la caja accesible correspondiente.

#### Scenario: Enlace profundo sin autenticar
- **WHEN** una persona no autenticada abre un deep link de caja
- **THEN** tras autenticarse puede continuar hasta el destino previsto.

#### Scenario: Escaneo externo autenticado
- **WHEN** una persona autenticada abre el enlace HTTPS de una etiqueta nueva con la cámara externa
- **THEN** llega directamente al detalle de esa caja y puede consultar su contenido sin pasar por la tarjeta de escaneo.

#### Scenario: Caja de otro almacén accesible
- **WHEN** el enlace identifica una caja de otro almacén del que la persona es miembro
- **THEN** la aplicación selecciona ese almacén y abre el detalle de esa caja.

#### Scenario: Caja sin acceso o inexistente
- **WHEN** el enlace identifica una caja sin permiso o que ya no existe
- **THEN** la aplicación muestra un error comprensible y no revela su contenido.

#### Scenario: Apertura desde la cámara del dispositivo
- **WHEN** el usuario abre el enlace QR externo en un dispositivo con la PWA instalada
- **THEN** el detalle se muestra en la PWA si el sistema la asocia al enlace según la elección del usuario, o en la aplicación web del navegador en caso contrario.

### Requirement: Rendimiento medible de la búsqueda de artículos
El sistema SHALL reducir la latencia de búsqueda en almacenes medianos sin cambiar los artículos devueltos, su orden de relevancia ni los filtros existentes.

#### Scenario: Mejora de latencia en un almacén con 10.000 artículos
- **GIVEN** una base PostgreSQL con 10.000 artículos activos y un p95 de referencia capturado en el mismo entorno antes del cambio
- **WHEN** se ejecuta el mismo conjunto reproducible de búsquedas selectivas de tres o más caracteres, incluidos título, descripción, alias, tag y ruta de caja
- **THEN** el p95 del endpoint es al menos un 30 % menor que la referencia y cada consulta devuelve los mismos IDs en el mismo orden

### Requirement: Filtro de articulos con foto
El sistema SHALL ofrecer en Inicio un filtro visible para mostrar solo los artículos que tienen foto.

#### Scenario: Activar Con foto
- **WHEN** una persona activa el filtro «Con foto»
- **THEN** la lista muestra únicamente artículos con foto y el recuento se actualiza.

### Requirement: Resultado de escaneo con acciones directas
La pantalla de escaneo SHALL mostrar la caja identificada con su ruta y número de artículos, y ofrecer abrirla o crear un lote en ella.

#### Scenario: Codigo leido
- **WHEN** la cámara o la entrada manual identifican una caja accesible
- **THEN** la pantalla muestra «Caja encontrada» con su nombre, ruta y número de artículos, y las acciones «Abrir caja» y «Nuevo lote aquí».

#### Scenario: Caja de otro almacen
- **GIVEN** la caja escaneada pertenece a otro almacén del que la persona es miembro
- **WHEN** se identifica la caja
- **THEN** la aplicación cambia a ese almacén, lo indica y muestra la caja encontrada.

#### Scenario: Codigo no encontrado
- **WHEN** el código introducido no corresponde a ninguna caja accesible
- **THEN** la pantalla muestra un error comprensible sin abandonar la pantalla de escaneo.

### Requirement: Cajas escaneadas recientemente
La pantalla de escaneo SHALL listar las últimas cajas identificadas en el dispositivo para el almacén activo, guardadas solo localmente.

#### Scenario: Volver a una caja reciente
- **WHEN** una persona abre Escanear tras haber identificado cajas antes
- **THEN** ve hasta cinco cajas recientes con su código y cuándo se escanearon, y puede abrir cualquiera de ellas.

#### Scenario: Cerrar sesion
- **WHEN** la persona cierra sesión
- **THEN** la lista de cajas recientes del dispositivo se borra.

### Requirement: Búsqueda contextual de artículos coherente con Inicio
El sistema SHALL aplicar a la búsqueda de artículos dentro de una caja el mismo tratamiento de términos, campos y orden de relevancia que a la búsqueda de Inicio, limitado al subárbol de la caja abierta del warehouse activo; ambas búsquedas SHALL ordenar por relevancia descendente, nombre ascendente y fecha de creación descendente.

#### Scenario: Términos en campos distintos
- **WHEN** una persona busca dos términos presentes en el título y la descripción de un artículo del subárbol, en cualquier orden
- **THEN** el artículo aparece en los resultados de esa caja.

#### Scenario: Alias, etiqueta, nota y ruta
- **WHEN** una consulta coincide con un alias, etiqueta, nota destacada o ruta de caja de un artículo del subárbol
- **THEN** el artículo aparece igual que en Inicio.

#### Scenario: Tildes, mayúsculas y orden
- **WHEN** una persona busca sin tildes o con otra capitalización en escritorio o móvil
- **THEN** obtiene las mismas coincidencias y en el mismo orden relativo que en Inicio, y ve un estado vacío claro cuando no hay resultados.

#### Scenario: Caracteres especiales
- **WHEN** la consulta contiene `%`, `_` u otros caracteres especiales
- **THEN** se tratan como texto literal y no amplían la búsqueda.

#### Scenario: Aislamiento
- **WHEN** existe una coincidencia en otra caja fuera del subárbol o en otro almacén
- **THEN** la búsqueda contextual no revela ese artículo.

### Requirement: Nota destacada buscable
El sistema SHALL incluir la nota destacada de un artículo entre los campos buscables de Inicio y de las cajas, con la misma normalización de tildes y mayúsculas. Una frase en la nota SHALL puntuar 50 y una consulta cuyos términos se reparten entre nota, nombre y descripción SHALL puntuar 45 si no existe una coincidencia de mayor prioridad.

#### Scenario: Buscar por nota en Inicio
- **WHEN** una persona busca en Inicio un término que solo aparece en la nota destacada de un artículo
- **THEN** el artículo aparece en los resultados.

#### Scenario: Términos repartidos con nota
- **WHEN** una consulta contiene términos presentes entre la nota, el nombre y la descripción de un artículo, sin una coincidencia de mayor prioridad
- **THEN** el artículo aparece tanto en Inicio como en su caja con puntuación 45 y el mismo orden relativo en ambas vistas.

### Requirement: QR independiente del almacén
El sistema SHALL resolver el QR, el código corto y el enlace de una caja por la caja y no por el almacén, aplicando la autorización del almacén al que pertenece en ese momento, también tras un traslado.

#### Scenario: Miembro del almacén actual
- **WHEN** una persona miembro del almacén al que pertenece ahora la caja escanea su QR o abre su enlace
- **THEN** la caja se abre en ese almacén, cambiando el almacén activo si es necesario.

#### Scenario: Persona sin acceso
- **WHEN** una persona que no es miembro del almacén al que pertenece la caja escanea su QR, introduce su código o abre su enlace, incluida una caja trasladada desde uno de sus almacenes
- **THEN** ve «No tienes acceso a esta caja porque no pertenece a ninguno de tus almacenes», sin que se revelen el nombre de la caja ni su almacén, en escritorio y móvil.

#### Scenario: Escaneada recientemente
- **WHEN** una persona abre desde «Cajas escaneadas recientemente» una caja trasladada a un almacén del que no es miembro
- **THEN** ve el mismo mensaje de acceso y puede quitar la entrada de la lista.

#### Scenario: Código corto ambiguo tras el traslado
- **WHEN** el código corto conservado coincide con el de otra caja accesible a la misma persona
- **THEN** la API conserva el 409 de código ambiguo y la interfaz explica que debe usar el QR o enlace, sin elegir arbitrariamente una caja.
