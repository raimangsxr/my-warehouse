# search-and-qr Specification

## Purpose

Define la busqueda y el filtrado de articulos, las etiquetas y la identificacion y navegacion a cajas mediante codigos QR y enlaces directos.

## Requirements

### Requirement: Busqueda y filtros de articulos
El sistema SHALL ofrecer busqueda en tiempo real de articulos en Home que ignore mayusculas y tildes en los campos buscables y permita encontrar todos los terminos de una consulta en el titulo y/o la descripcion, aunque aparezcan en distinto orden o repartidos entre ambos campos. Se conservaran las coincidencias existentes por alias, tags, ubicacion y ruta de caja, asi como los filtros visibles para favoritos y stock agotado.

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
- **WHEN** una consulta coincide con un alias, tag, ubicacion fisica o ruta de caja de un articulo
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
- **THEN** los filtros (Todos, Favoritos, Sin stock, Con foto) ocupan una fila y la nube de etiquetas otra distinta, con cada etiqueta acompañada de su número de artículos.

#### Scenario: Activar y quitar una etiqueta
- **WHEN** una persona pulsa una etiqueta de la nube y después «Quitar etiqueta»
- **THEN** la lista se filtra por esa única etiqueta, que se resalta, y vuelve a mostrar todos los artículos al quitarla.

#### Scenario: Nube en movil
- **WHEN** una persona pulsa «Etiquetas» en Inicio en móvil
- **THEN** se abre una hoja inferior con la nube completa, sin desplazamiento horizontal, y al elegir una etiqueta la hoja se cierra con el filtro aplicado.

### Requirement: Identificacion de cajas por QR
El sistema SHALL permitir localizar cajas mediante escaneo cuando el navegador lo soporte o entrada manual del codigo corto o token.

#### Scenario: Lectura QR no disponible
- **WHEN** el navegador no puede leer automaticamente un QR
- **THEN** la persona puede introducir manualmente el codigo identificador de caja.

#### Scenario: Codigo corto ambiguo
- **WHEN** un codigo corto identifica ambiguamente mas de una caja
- **THEN** la API responde HTTP 409 en lugar de seleccionar arbitrariamente.

### Requirement: Continuidad de deep links de QR
El sistema SHALL conservar el destino de un enlace de caja durante el inicio de sesion.

#### Scenario: Enlace profundo sin autenticar
- **WHEN** una persona no autenticada abre un deep link de caja
- **THEN** tras autenticarse puede continuar hasta el destino previsto.

### Requirement: Rendimiento medible de la búsqueda de artículos
El sistema SHALL reducir la latencia de búsqueda en almacenes medianos sin cambiar los artículos devueltos, su orden de relevancia ni los filtros existentes.

#### Scenario: Mejora de latencia en un almacén con 10.000 artículos
- **GIVEN** una base PostgreSQL con 10.000 artículos activos y un p95 de referencia capturado en el mismo entorno antes del cambio
- **WHEN** se ejecuta el mismo conjunto reproducible de búsquedas selectivas de tres o más caracteres, incluidos título, descripción, alias, tag, ubicación y ruta de caja
- **THEN** el p95 del endpoint es al menos un 30 % menor que la referencia y cada consulta devuelve los mismos IDs en el mismo orden

### Requirement: Filtro de articulos con foto
El sistema SHALL ofrecer en Inicio un filtro visible para mostrar solo los artículos que tienen foto.

#### Scenario: Activar Con foto
- **WHEN** una persona activa el filtro «Con foto»
- **THEN** la lista muestra únicamente artículos con foto y el recuento se actualiza.
