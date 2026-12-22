# Spec Delta

## ADDED Requirements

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
