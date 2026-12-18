# Spec Delta

## ADDED Requirements

### Requirement: Intake por lotes solo en cajas normales
El sistema SHALL impedir que un lote de intake se cree, redirija o confirme con destino a una caja de medicamentos mientras ese flujo no solicite los datos de cada caja física.

#### Scenario: Selección de destino
- **GIVEN** el flujo de lote todavía no solicita caducidad y contenido por caja física
- **WHEN** un miembro elige el destino de un lote de intake
- **THEN** no puede seleccionar una caja de medicamentos.

#### Scenario: Petición directa o destino cambiado
- **GIVEN** el flujo de lote todavía no solicita caducidad y contenido por caja física
- **WHEN** la API recibe un lote dirigido a una caja de medicamentos o se intenta confirmar uno cuyo destino pasó a ser incompatible
- **THEN** rechaza la operación sin crear artículos, stock ni cajas físicas parcialmente.
