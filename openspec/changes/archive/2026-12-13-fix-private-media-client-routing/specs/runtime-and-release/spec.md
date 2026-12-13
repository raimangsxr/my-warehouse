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

### Requirement: Produccion Kubernetes alineada con imagenes
El despliegue Kubernetes SHALL reutilizar las imagenes publicadas, ejecutar migraciones fuera del proceso backend y enrutar la API, media y frontend mediante ingress.

#### Scenario: Actualizacion de despliegue
- **WHEN** se aplica una nueva version en Kubernetes
- **THEN** se utilizan las imagenes publicadas y se ejecuta la migracion de esquema mediante job separado del proceso backend.

#### Scenario: Cliente compatible con la entrega privada de media
- **GIVEN** una release cuyo backend entrega fotos por `/api/private-media/{warehouse_id}/...`
- **WHEN** se actualiza el frontend y el backend en Kubernetes a esa release
- **THEN** el bundle servido carga las URLs históricas de fotos por la API privada y no solicita los binarios por `/media/...`.
