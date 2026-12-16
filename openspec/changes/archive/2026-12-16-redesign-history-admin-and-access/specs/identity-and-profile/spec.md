# Spec Delta

## ADDED Requirements

### Requirement: Indicacion de robustez al crear contrasena
El registro SHALL indicar la robustez de la contraseña mientras se escribe, manteniendo como única regla obligatoria el mínimo de 8 caracteres.

#### Scenario: Contrasena corta
- **WHEN** una persona escribe una contraseña de menos de 8 caracteres al registrarse
- **THEN** el indicador la marca como demasiado corta y el formulario no permite crear la cuenta.

#### Scenario: Contrasena larga
- **WHEN** la contraseña tiene 12 caracteres o más
- **THEN** el indicador la marca como segura y el formulario permite crear la cuenta.
