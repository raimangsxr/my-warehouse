# Spec Delta

## MODIFIED Requirements

### Requirement: Sincronizacion iniciada manualmente
El sistema SHALL ofrecer sincronizacion explicita desde el indicador de sincronización de la navegación, desde Configuración y mediante los gestos explícitos documentados, sin ejecutarla automaticamente al reconectarse.

#### Scenario: Red vuelve a estar disponible
- **WHEN** el dispositivo recupera conexion
- **THEN** no se inicia automaticamente una sincronizacion del backlog por ese solo hecho.

#### Scenario: Administrador inicia sync
- **WHEN** un Administrador selecciona «Forzar sync»
- **THEN** el sistema ejecuta el flujo manual de sincronizacion disponible.

#### Scenario: Sincronizar desde el indicador
- **GIVEN** comandos pendientes de stock o favoritos en la cola offline
- **WHEN** un miembro pulsa «Sincronizar ahora» en el indicador de sincronización
- **THEN** el cliente envía la cola con las mismas reglas de permisos del envío manual y actualiza el número de pendientes según las confirmaciones.
