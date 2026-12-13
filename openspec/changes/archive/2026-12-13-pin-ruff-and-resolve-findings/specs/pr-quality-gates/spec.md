# Spec Delta

## ADDED Requirements

### Requirement: El análisis estático del backend se valida en cada Pull Request
El workflow SHALL ejecutar el análisis estático del backend con una versión de Ruff fijada y señalar como fallido el control si quedan diagnósticos.

#### Scenario: Backend sin diagnósticos
- **WHEN** Ruff termina sin diagnósticos para un Pull Request a `main`
- **THEN** el control de análisis estático se informa como satisfactorio.

#### Scenario: Backend con diagnósticos
- **WHEN** Ruff encuentra uno o más diagnósticos en un Pull Request a `main`
- **THEN** el control de análisis estático se informa como fallido.
