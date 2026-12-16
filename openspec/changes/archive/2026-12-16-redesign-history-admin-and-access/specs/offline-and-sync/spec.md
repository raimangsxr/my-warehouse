# Spec Delta

## ADDED Requirements

### Requirement: Conflictos identificados por nombre
La pantalla de conflictos SHALL identificar cada conflicto por el nombre del artículo o caja afectado y resumir la diferencia entre servidor y dispositivo, mostrando los datos técnicos solo bajo demanda.

#### Scenario: Revisar un conflicto
- **WHEN** un Administrador abre Conflictos
- **THEN** cada conflicto muestra el nombre del elemento, el cambio del dispositivo frente al valor del servidor y las acciones Mantener servidor y Mantener cliente.

#### Scenario: Ver detalle tecnico
- **WHEN** el Administrador despliega «Detalles técnicos» de un conflicto
- **THEN** ve el identificador del comando, las versiones y el contenido original.
