# Spec Delta

## ADDED Requirements

### Requirement: Ultimos movimientos en el detalle del articulo
El detalle de un artículo SHALL mostrar sus eventos de actividad más recientes como frases legibles, con enlace a la actividad completa filtrada por ese artículo.

#### Scenario: Articulo con movimientos
- **WHEN** un miembro abre el detalle de un artículo con ajustes de stock y un movimiento de caja
- **THEN** ve los últimos eventos de ese artículo, como «Luis lo movió desde Estantería B · ayer», y un enlace «Ver toda la actividad».

#### Scenario: Articulo sin actividad
- **WHEN** el artículo no tiene eventos
- **THEN** el bloque de movimientos no se muestra.
