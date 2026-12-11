# Spec Delta

## ADDED Requirements

### Requirement: Media privada fuera de la cache PWA
El Service Worker SHALL excluir las respuestas de media privada de los grupos de cache persistente para que la retirada de membresía no conserve imágenes accesibles desde esa cache.

#### Scenario: Foto solicitada con Service Worker activo
- **WHEN** un miembro solicita una foto privada con el Service Worker activo
- **THEN** la respuesta no se almacena en la cache del Service Worker.

#### Scenario: Cache histórica
- **GIVEN** una versión anterior de la PWA almacenó fotos en el grupo `media`
- **WHEN** la aplicación actualizada se inicia
- **THEN** elimina las entradas históricas de ese grupo y solicita fotos por una ruta fuera de él.

#### Scenario: Membresía retirada
- **GIVEN** una foto que el usuario vio anteriormente
- **WHEN** se retira su membresía y vuelve a solicitarla
- **THEN** no recibe la foto desde la cache de la PWA.
