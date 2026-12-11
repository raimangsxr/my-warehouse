## Purpose

Establece las condiciones de ejecucion local, persistencia, readiness, configuracion segura y despliegue reproducible en los entornos previstos.

## ADDED Requirements

### Requirement: Entorno local reproducible con Compose
El proyecto SHALL permitir arrancar un entorno local integrado con PostgreSQL, migraciones, backend y frontend mediante Docker Compose.

#### Scenario: Arranque de stack local
- **WHEN** una persona desarrolla con el Compose del repositorio
- **THEN** arranca `postgres`, `migrate`, `backend` y `frontend`, ejecutando las migraciones antes de servir el backend.

### Requirement: Datos de media persistentes
El despliegue SHALL conservar los archivos de media del backend mas alla de reinicios de contenedor.

#### Scenario: Reiniciar backend con media existente
- **WHEN** se reinicia el contenedor backend de un entorno correctamente configurado
- **THEN** las fotos previamente persistidas siguen disponibles.

### Requirement: Readiness por comprobacion explicita
El runtime SHALL exponer `GET /health` para comprobaciones de servicio y no depender de un Docker `HEALTHCHECK` en la imagen backend.

#### Scenario: Orquestador evalua backend
- **WHEN** un despliegue necesita evaluar la disponibilidad del backend
- **THEN** utiliza la ruta `/health` conforme a las probes/smoke checks documentados.

### Requirement: Ejecucion con privilegios limitados
El despliegue SHALL usar contenedores sin privilegios de root para backend y frontend de produccion.

#### Scenario: Arranque en produccion
- **WHEN** se ejecutan las imagenes de produccion
- **THEN** backend utiliza uid 10001 y frontend sirve HTTP en el puerto 8080 sin privilegios root.

### Requirement: Release versionado de imagenes
El pipeline SHALL publicar imagenes backend/frontend etiquetadas con el tag de release y `latest`, conservando el identificador de release usado por el bump de despliegue.

#### Scenario: Publicacion de release
- **WHEN** se publica una release
- **THEN** ambas imagenes se distribuyen con las etiquetas documentadas y el flujo conserva el artefacto `release-tag`.

### Requirement: Version de frontend incorporada en build
El pipeline SHALL proporcionar `APP_VERSION` con la version del release al build frontend e incorporarla en el bundle para reflejarla en la interfaz y la PWA.

#### Scenario: Frontend construido desde una release
- **WHEN** se genera la imagen frontend de produccion desde un tag de release
- **THEN** la version incluida en el bundle corresponde a ese tag.

### Requirement: Produccion Kubernetes alineada con imagenes
El despliegue Kubernetes SHALL reutilizar las imagenes publicadas, ejecutar migraciones fuera del proceso backend y enrutar la API, media y frontend mediante ingress.

#### Scenario: Actualizacion de despliegue
- **WHEN** se aplica una nueva version en Kubernetes
- **THEN** se utilizan las imagenes publicadas y se ejecuta la migracion de esquema mediante job separado del proceso backend.

### Requirement: Manejo de configuracion sensible
El entorno SHALL requerir las credenciales de base de datos, firma JWT y cifrado para configurar el backend sin incorporarlas al codigo fuente.

#### Scenario: Faltan secretos requeridos por Compose
- **WHEN** se intenta configurar el stack sin `DATABASE_PASSWORD`, `JWT_SECRET` o `SECRET_ENCRYPTION_KEY`
- **THEN** la validacion de configuracion informa que faltan valores requeridos.
