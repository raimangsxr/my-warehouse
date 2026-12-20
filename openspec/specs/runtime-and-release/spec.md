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

### Requirement: Versión de release del backend consultable
El backend SHALL exponer `GET /version` sin autenticación y devolver en `version` el valor de `APP_VERSION` incorporado en su imagen. Cuando no se proporcione una versión de release, el valor será `dev`.

#### Scenario: Backend ejecutándose desde una release
- **WHEN** una imagen construida para la release `0.9.1` atiende `GET /version`
- **THEN** la respuesta contiene `"version": "0.9.1"`

#### Scenario: Backend local sin versión de release
- **WHEN** el backend se ejecuta sin un valor `APP_VERSION` de release
- **THEN** `GET /version` devuelve `"version": "dev"`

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

### Requirement: Migraciones verificadas antes de publicar imágenes
El pipeline de release SHALL comprobar que la cadena Alembic es coherente y que las migraciones pueden aplicarse a una base PostgreSQL efímera antes de publicar imágenes.

#### Scenario: Migraciones válidas
- **WHEN** la cadena de revisiones es coherente y el upgrade termina correctamente en PostgreSQL de prueba
- **THEN** el workflow puede continuar a publicar imágenes.

#### Scenario: Migración rota
- **WHEN** la cadena tiene error o el upgrade falla en PostgreSQL de prueba
- **THEN** el workflow falla antes de publicar cualquiera de las imágenes.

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

### Requirement: Produccion Kubernetes alineada con imagenes
El despliegue Kubernetes SHALL reutilizar las imagenes publicadas, ejecutar migraciones fuera del proceso backend y enrutar la API, media y frontend mediante ingress.

#### Scenario: Actualizacion de despliegue
- **WHEN** se aplica una nueva version en Kubernetes
- **THEN** se utilizan las imagenes publicadas y se ejecuta la migracion de esquema mediante job separado del proceso backend.

#### Scenario: Cliente compatible con la entrega privada de media
- **GIVEN** una release cuyo backend entrega fotos por `/api/private-media/{warehouse_id}/...`
- **WHEN** se actualiza el frontend y el backend en Kubernetes a esa release
- **THEN** el bundle servido carga las URLs históricas de fotos por la API privada y no solicita los binarios por `/media/...`.

### Requirement: Manejo de configuracion sensible
El entorno SHALL requerir las credenciales de base de datos, firma JWT y cifrado para configurar el backend sin incorporarlas al codigo fuente.

#### Scenario: Faltan secretos requeridos por Compose
- **WHEN** se intenta configurar el stack sin `DATABASE_PASSWORD`, `JWT_SECRET` o `SECRET_ENCRYPTION_KEY`
- **THEN** la validacion de configuracion informa que faltan valores requeridos.

### Requirement: SMTP del sistema configurable por entorno
El despliegue SHALL admitir un SMTP del sistema opcional, configurado por variables de entorno, con su contraseña proporcionada como secreto y nunca incluida en el código fuente ni en manifiestos versionados.

#### Scenario: Despliegue sin SMTP del sistema
- **WHEN** el backend arranca sin las variables del SMTP del sistema
- **THEN** arranca con normalidad y los correos del sistema no se envían.

#### Scenario: Despliegue con SMTP del sistema
- **GIVEN** las variables del SMTP del sistema definidas en Compose o en Kubernetes, con la contraseña en el Secret
- **WHEN** el backend envía un correo del sistema
- **THEN** usa ese servidor, remitente y modo de cifrado (`starttls`, `ssl` o `none`) sin requerir ningún warehouse.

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
