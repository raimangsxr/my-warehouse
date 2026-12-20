# Spec Delta

## MODIFIED Requirements

### Requirement: Bump de manifiestos solo tras un release exitoso
El workflow de actualización de manifiestos SHALL ejecutarse solo cuando `Release Images` finalice correctamente a partir de un evento de release. Para un tag nuevo, SHALL actualizar los manifiestos del backend, frontend, migración y CronJob de avisos de caducidad con las imágenes publicadas para ese tag.

#### Scenario: Release publicado correctamente
- **GIVEN** el tag de release es `1.5.0` y al menos uno de los manifiestos usa otro tag
- **WHEN** `Release Images` termina correctamente tras un evento de release
- **THEN** el workflow descarga el artefacto `release-tag` y abre una PR donde `backend.yaml`, `migration-job.yaml` y `medication-expiry-cronjob.yaml` usan el tag `1.5.0` de la imagen backend, y `frontend.yaml` usa el tag `1.5.0` de la imagen frontend

#### Scenario: Validación de Pull Request correcta
- **WHEN** `Release Images` termina correctamente tras un evento `pull_request`
- **THEN** el workflow de actualización de manifiestos no se ejecuta

#### Scenario: Validación de release fallida
- **WHEN** `Release Images` termina con error tras un evento de release
- **THEN** el workflow de actualización de manifiestos no se ejecuta
