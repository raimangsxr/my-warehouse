# Spec Delta

## ADDED Requirements

### Requirement: Actividad de traslado entre almacenes
El sistema SHALL registrar el traslado en ambos almacenes en la misma transacción que lo confirma, conservando en el origen solo un evento mínimo.

#### Scenario: Evento en origen
- **WHEN** termina un traslado
- **THEN** la actividad del origen muestra «Caja «Nombre» trasladada a otro almacén» con la persona y la fecha, sin enlace a la caja ni a sus artículos, y deja de mostrar los eventos de los elementos trasladados.

#### Scenario: Evento en destino
- **WHEN** termina un traslado
- **THEN** la actividad del destino muestra «Caja «Nombre» recibida desde otro almacén» con los recuentos trasladados, junto al historial anterior de esos elementos.

#### Scenario: Exportación posterior
- **WHEN** un Administrador exporta cualquiera de los dos almacenes tras el traslado
- **THEN** la exportación del destino incluye los elementos trasladados y su historial, y la del origen no los incluye.
