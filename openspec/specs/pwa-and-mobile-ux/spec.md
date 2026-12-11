# pwa-and-mobile-ux Specification

## Purpose

Define la experiencia web instalable y movil, la visibilidad de version, la navegacion y las acciones disponibles segun el perfil.

## Requirements

### Requirement: Indicadores de instalacion y actualizacion PWA
El sistema SHALL mostrar a toda persona autenticada el estado basico de instalacion, version y actualizacion de la aplicacion.

#### Scenario: Usuario abre perfil
- **WHEN** un usuario autenticado abre el apartado de PWA en Perfil
- **THEN** puede consultar instalacion, version actual, disponibilidad de nueva version y ultima comprobacion.

### Requirement: Diagnostico avanzado limitado al Administrador
El sistema SHALL mostrar informacion tecnica PWA ampliada solo a un Administrador del warehouse activo.

#### Scenario: Contribuidor abre diagnostico PWA
- **WHEN** un Contribuidor consulta el diagnostico
- **THEN** solo recibe el resumen basico, no el detalle administrativo.

### Requirement: Preferencia de vista de articulos
El sistema SHALL mantener la preferencia Cards/Lista en desktop y presentar Cards en movil.

#### Scenario: Pantalla movil
- **WHEN** el usuario consulta articulos en una pantalla movil
- **THEN** la aplicacion presenta vista de tarjetas.

### Requirement: Acciones de articulos accesibles en movil
El sistema SHALL conservar acciones principales visibles y acceso a acciones secundarias sin impedir el desplazamiento vertical nativo.

#### Scenario: Desplazamiento dentro de tarjeta movil
- **WHEN** la persona realiza gesto de scroll vertical sobre una tarjeta
- **THEN** la tarjeta no ejecuta accidentalmente su accion de tap y la pagina se desplaza.

#### Scenario: Acciones desde teclado
- **WHEN** una persona utiliza teclado para navegar acciones de articulo
- **THEN** las acciones siguen etiquetadas y utilizables con foco.

### Requirement: Respuestas de API autenticadas fuera de la cache PWA
El Service Worker SHALL mantener las respuestas de `/api/**` fuera de sus grupos de cache, incluidas las respuestas de solicitudes autenticadas.

#### Scenario: Respuesta de API autenticada
- **WHEN** una persona autenticada solicita un recurso de `/api/**` con el Service Worker activo
- **THEN** la respuesta no se almacena en la cache del Service Worker.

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
