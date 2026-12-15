# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Filtro de articulos con foto
El sistema SHALL ofrecer en Inicio un filtro visible para mostrar solo los artículos que tienen foto.

#### Scenario: Activar Con foto
- **WHEN** una persona activa el filtro «Con foto»
- **THEN** la lista muestra únicamente artículos con foto y el recuento se actualiza.
