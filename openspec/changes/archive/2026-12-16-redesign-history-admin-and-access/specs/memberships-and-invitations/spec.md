# Spec Delta

## ADDED Requirements

### Requirement: Invitar desde Miembros
La pantalla Miembros SHALL permitir a un Administrador invitar al almacén activo con email opcional y rol, mostrando el enlace manual para copiar y el estado de entrega del correo.

#### Scenario: Invitacion desde Miembros
- **WHEN** un Administrador crea una invitación desde Miembros
- **THEN** la invitación es para el almacén activo, con Contribuidor como rol por defecto, y la pantalla muestra el enlace y el estado de entrega.

#### Scenario: Invitar a otro almacen
- **GIVEN** un Administrador de dos almacenes
- **WHEN** quiere invitar al almacén que no está activo
- **THEN** cambia de almacén desde la navegación y crea la invitación desde Miembros.
