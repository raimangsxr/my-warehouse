# Spec Delta

## ADDED Requirements

### Requirement: Entrada unificada de cajas físicas en borradores
Cada caja física de un borrador de medicamento SHALL recoger su caducidad con el mismo campo `MM/AAAA` con máscara, rango y aviso de fecha pasada que el alta individual, y su contenido con el mismo selector segmentado `Mucho | Poco`, sin desplegables de mes ni de contenido.

#### Scenario: Completar una caja del borrador
- **WHEN** un miembro escribe `032027` en la caducidad de una caja física del borrador y pulsa «Mucho»
- **THEN** la caja muestra `03/2027` y contenido `Mucho`, y cuenta como completa.

#### Scenario: Fecha fuera de rango en el borrador
- **GIVEN** el año actual es 2027
- **WHEN** un miembro introduce `03/2040` en una caja física del borrador
- **THEN** la caja indica el error y el borrador sigue pendiente de completar.

#### Scenario: Borrador en móvil compacto
- **GIVEN** una pantalla de 320×640
- **WHEN** un miembro edita las cajas físicas de un borrador de medicamento
- **THEN** el campo de caducidad, el selector de contenido y la acción de quitar caja son visibles y utilizables sin desplazamiento horizontal.
