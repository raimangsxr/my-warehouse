# Spec Delta

## MODIFIED Requirements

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
