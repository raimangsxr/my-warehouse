# offline-and-sync Specification

## Purpose

Describe el contrato de la API de sincronización para resolver conflictos, incluido el rechazo de `merge` y la conservación del estado ante una resolución no admitida.

## Requirements

### Requirement: Rechazar merge en la API de resolución
La API de resolución de conflictos SHALL rechazar `merge` con HTTP 422 y conservar el conflicto y la entidad sin cambios.

#### Scenario: Consumidor envía merge no soportado
- **WHEN** un Administrador envía `resolution: "merge"` a `POST /api/sync/resolve` para un conflicto abierto
- **THEN** la API responde HTTP 422, el conflicto sigue abierto y no se incrementa la versión de la entidad ni se añade un cambio al registro de sincronización.

### Requirement: Online-first con cola offline limitada
El sistema SHALL operar principalmente con red y limitar la cola offline del cliente a ajustes de stock y cambios de favoritos que fallen por problemas de conectividad.

#### Scenario: Fallo de red al ajustar stock
- **WHEN** un usuario ajusta stock y falla la peticion por problemas de red
- **THEN** el cliente refleja el cambio de forma optimista y guarda un comando pendiente.

#### Scenario: Operacion diferente de stock o favorito
- **WHEN** se intenta operar sin red sobre una capacidad no soportada por la cola offline
- **THEN** la aplicacion no promete un guardado offline completo.

### Requirement: Sincronizacion iniciada manualmente
El sistema SHALL ofrecer sincronizacion explicita en Settings sin ejecutarla automaticamente al reconectarse.

#### Scenario: Red vuelve a estar disponible
- **WHEN** el dispositivo recupera conexion
- **THEN** no se inicia automaticamente una sincronizacion del backlog por ese solo hecho.

#### Scenario: Administrador inicia sync
- **WHEN** un Administrador selecciona «Forzar sync»
- **THEN** el sistema ejecuta el flujo manual de sincronizacion disponible.

### Requirement: Aplicacion idempotente de comandos
El sistema SHALL soportar la deduplicacion de operaciones de sincronizacion mediante identificadores de comando.

#### Scenario: Reenvio de un comando ya procesado
- **WHEN** llega de nuevo un comando de sincronizacion ya procesado
- **THEN** el sistema evita aplicar dos veces el mismo efecto.

### Requirement: Resolucion limitada de conflictos
El sistema SHALL ofrecer las opciones actuales `keep_server` y `keep_client` para resolver conflictos, sin ofrecer un flujo operativo de merge no implementado.

#### Scenario: Conflicto requiere decision
- **WHEN** un Administrador abre un conflicto de sincronizacion
- **THEN** puede elegir mantener el servidor o el cliente, sin una tercera opcion de fusion automatica.

### Requirement: Envío manual de cola limitada por Contribuidores
El sistema SHALL permitir a un Contribuidor enviar manualmente comandos pendientes de stock y favoritos de un warehouse donde mantiene membresía, sin concederle operaciones administrativas de sincronización.

#### Scenario: Contribuidor reenvía ajuste de stock
- **GIVEN** un ajuste de stock pendiente por fallo de conectividad
- **WHEN** el Contribuidor inicia el envío manual al recuperar la red
- **THEN** el servidor aplica el ajuste una sola vez y el cliente retira el comando confirmado.

#### Scenario: Contribuidor intenta comando privilegiado
- **WHEN** un Contribuidor envía un comando de sync distinto de stock o favorito
- **THEN** el backend lo deniega sin aplicar cambios parciales del envío.

#### Scenario: Contribuidor sin membresía
- **WHEN** una persona retirada intenta enviar la cola del warehouse
- **THEN** el backend deniega el envío y el cliente no lo presenta como aplicado.

### Requirement: Encolado limitado a fallos de conectividad
El cliente SHALL encolar ajustes de stock y favoritos únicamente cuando falla la conectividad, y SHALL conservar el estado anterior ante una respuesta HTTP de rechazo.

#### Scenario: Fallo de conectividad
- **WHEN** una petición de ajuste o favorito falla sin respuesta del servidor por conectividad
- **THEN** el cliente encola el comando y muestra el estado optimista como pendiente.

#### Scenario: Rechazo de servidor
- **WHEN** el servidor responde 400, 403, 404, 409 o 500 a un ajuste o favorito
- **THEN** el cliente muestra el error, no encola el comando y no presenta el cambio como guardado.
