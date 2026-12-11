## Purpose

Especifica el funcionamiento de la aplicacion sin conexion, el registro de operaciones pendientes, la sincronizacion y los conflictos de datos.

## ADDED Requirements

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
