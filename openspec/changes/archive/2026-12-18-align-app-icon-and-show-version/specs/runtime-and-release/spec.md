# Spec Delta

## ADDED Requirements

### Requirement: Versión frontend activa visible en el shell
El shell autenticado SHALL mostrar de forma discreta la versión del frontend que la persona está ejecutando, junto a la marca de la aplicación.

#### Scenario: Versión de release en escritorio o tablet
- **GIVEN** el cliente frontend cargado corresponde a la versión `1.2.3`
- **WHEN** una persona autenticada usa cualquier ruta del shell en escritorio o tablet
- **THEN** la zona de marca muestra `Versión 1.2.3` en texto pequeño y legible.

#### Scenario: Versión de release en teléfono
- **GIVEN** el cliente frontend cargado corresponde a la versión `1.2.3`
- **WHEN** una persona autenticada usa cualquier ruta del shell en un teléfono
- **THEN** puede leer `Versión 1.2.3` en una zona compacta del shell sin que tape otros controles.

#### Scenario: Nueva versión detectada pero no aplicada
- **GIVEN** el cliente activo es la versión `1.2.3` y se ha detectado la versión `1.2.4`
- **WHEN** la actualización todavía no se ha aplicado
- **THEN** el shell sigue mostrando `Versión 1.2.3` como versión en ejecución.

#### Scenario: Versión de desarrollo
- **GIVEN** el cliente frontend cargado usa la versión por defecto `dev`
- **WHEN** una persona autenticada abre el shell
- **THEN** la zona de marca muestra `Versión dev`.
