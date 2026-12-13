# Spec Delta

## MODIFIED Requirements

### Requirement: Version de frontend incorporada en build
El pipeline SHALL proporcionar `APP_VERSION` con la version del release al build frontend e incorporarla en el bundle para reflejarla en la interfaz y la PWA.

#### Scenario: Frontend construido desde una release
- **WHEN** se genera la imagen frontend de produccion desde un tag de release
- **THEN** la version incluida en el bundle corresponde a ese tag.

#### Scenario: Versiones del bundle y del Service Worker coinciden
- **GIVEN** una imagen frontend construida desde un tag de release
- **WHEN** se sirve el bundle y su manifiesto de Service Worker
- **THEN** la interfaz y `appData.version` identifican el mismo tag de release.

#### Scenario: Nueva version detectada por una PWA instalada
- **GIVEN** una PWA instalada con una version anterior
- **WHEN** se publica una nueva version frontend con su tag de release incrementado
- **THEN** el bundle y `appData.version` usan ese tag nuevo y el Service Worker detecta la actualización disponible.
