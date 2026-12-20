# Proposal

## Why

El workflow de bump abre una PR tras publicar una release, pero no actualiza la imagen del CronJob de avisos de caducidad. El CronJob puede quedar ejecutando una versión anterior del backend aunque el Deployment ya use la release nueva.

## What Changes

- Incluir `medication-expiry-cronjob.yaml` entre los manifiestos que actualiza el workflow, usando la imagen backend y el tag de release calculados para esa ejecución.
- Precisar el requisito de release para que el bump cubra también la carga programada de avisos de caducidad.
- Añadir una regresión que confirme que el CronJob forma parte de los destinos del bump de backend y comparte su tag de release.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `runtime-and-release`: el bump tras una release exitosa actualiza el CronJob con la imagen backend de esa release.

## Impact

- `.github/workflows/bump-app.yml` y su cobertura de regresión.
- `manifests/my-warehouse/medication-expiry-cronjob.yaml` en `argocd-apps`, cuyo tag debe coincidir con la imagen backend de la release.
- No cambia la API ni la interfaz. El CronJob se ejecuta en segundo plano y envía avisos por correo; no añade acciones ni estados de interfaz en escritorio o móvil, por lo que no aplica un recorrido E2E de UI para esos tamaños.
