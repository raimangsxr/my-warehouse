# runtime-and-release Specification

## Purpose

Define how the version included in the frontend build is presented to users on the warehouses screen for release support and diagnosis.

## Requirements

### Requirement: Mostrar la versión incluida en el frontend
La pantalla de warehouses SHALL mostrar en un pie discreto la versión incluida en el bundle frontend, con el formato `Versión {version}`.

#### Scenario: Versión de release
- **WHEN** una persona abre la pantalla de warehouses y el bundle contiene la versión `1.2.3`
- **THEN** el pie muestra `Versión 1.2.3`

#### Scenario: Versión por defecto de desarrollo
- **WHEN** una persona abre la pantalla de warehouses y el bundle usa la versión por defecto `dev`
- **THEN** el pie muestra `Versión dev`

#### Scenario: Pantalla en viewport compacto
- **WHEN** la pantalla de warehouses se muestra en un viewport compacto con inset inferior de safe area
- **THEN** el pie respeta ese inset y no cubre las acciones de la pantalla
