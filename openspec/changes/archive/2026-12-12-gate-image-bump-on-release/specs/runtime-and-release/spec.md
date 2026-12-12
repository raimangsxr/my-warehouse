# Spec Delta

## ADDED Requirements

### Requirement: Bump de manifiestos solo tras un release exitoso
El workflow de actualización de manifiestos SHALL ejecutarse solo cuando `Release Images` finalice correctamente a partir de un evento de release.

#### Scenario: Release publicado correctamente
- **WHEN** `Release Images` termina correctamente tras un evento de release
- **THEN** el workflow de actualización puede descargar el artefacto `release-tag` y actualizar los manifiestos

#### Scenario: Validación de Pull Request correcta
- **WHEN** `Release Images` termina correctamente tras un evento `pull_request`
- **THEN** el workflow de actualización de manifiestos no se ejecuta

#### Scenario: Validación de release fallida
- **WHEN** `Release Images` termina con error tras un evento de release
- **THEN** el workflow de actualización de manifiestos no se ejecuta
