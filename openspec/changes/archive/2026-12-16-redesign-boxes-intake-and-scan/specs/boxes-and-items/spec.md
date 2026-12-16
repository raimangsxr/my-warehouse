# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

### Requirement: Etiqueta QR generada sin servicios externos
El sistema SHALL generar el código QR de la etiqueta imprimible de una caja en el propio cliente, sin enviar su token a servicios de terceros.

#### Scenario: Imprimir etiqueta
- **WHEN** un miembro imprime la etiqueta de una caja
- **THEN** la etiqueta muestra el nombre, el código corto y un QR que abre esa caja, y no se realiza ninguna petición a un dominio externo.
