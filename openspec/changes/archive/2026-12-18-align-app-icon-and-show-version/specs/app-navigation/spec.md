# Spec Delta

## ADDED Requirements

### Requirement: Marca del shell alineada con el icono PWA
El shell autenticado SHALL mostrar la misma identidad visual regular que identifica la PWA en todos sus layouts.

#### Scenario: Shell de escritorio o tablet
- **GIVEN** una persona autenticada usa la aplicación en escritorio o tablet
- **WHEN** se muestra el shell autenticado
- **THEN** la marca del shell usa la imagen regular de la PWA y conserva el nombre de la aplicación.

#### Scenario: Shell en teléfono
- **GIVEN** una persona autenticada usa la aplicación en un teléfono, en el navegador o instalada como PWA
- **WHEN** se muestra el shell autenticado
- **THEN** la misma imagen regular de la PWA es visible en el shell sin ocultar el selector del almacén ni el indicador de sincronización.
