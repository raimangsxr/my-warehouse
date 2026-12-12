# Spec Delta

## MODIFIED Requirements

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
