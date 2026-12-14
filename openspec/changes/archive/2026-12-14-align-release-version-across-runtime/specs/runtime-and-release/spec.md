# Spec Delta

## ADDED Requirements

### Requirement: Versión de release del backend consultable
El backend SHALL exponer `GET /version` sin autenticación y devolver en `version` el valor de `APP_VERSION` incorporado en su imagen. Cuando no se proporcione una versión de release, el valor será `dev`.

#### Scenario: Backend ejecutándose desde una release
- **WHEN** una imagen construida para la release `0.9.1` atiende `GET /version`
- **THEN** la respuesta contiene `"version": "0.9.1"`

#### Scenario: Backend local sin versión de release
- **WHEN** el backend se ejecuta sin un valor `APP_VERSION` de release
- **THEN** `GET /version` devuelve `"version": "dev"`

### Requirement: Versión única para artefactos de release
El pipeline SHALL usar el tag de GitHub como versión del bundle frontend, `ngsw.json.appData.version`, backend y metadatos OCI de ambas imágenes; SHALL fallar antes de publicar si alguna versión generada difiere del tag.

#### Scenario: Publicación con versiones coincidentes
- **WHEN** se construyen las imágenes para la release `0.9.1` y los artefactos usan ese tag
- **THEN** el bundle, `appData.version`, `GET /version`, las etiquetas de imagen y `org.opencontainers.image.version` identifican `0.9.1`

#### Scenario: Artefacto con versión discrepante
- **WHEN** un artefacto de la release contiene una versión distinta al tag de GitHub
- **THEN** el workflow falla antes de publicar cualquiera de las imágenes
