# Spec Delta

## MODIFIED Requirements

### Requirement: Online-first con cola offline limitada
El sistema SHALL operar principalmente con red y limitar la cola offline del cliente a ajustes simples de stock de artículos normales y cambios de favoritos que fallen por problemas de conectividad. Las altas y retiradas de cajas físicas de medicamentos SHALL requerir confirmación del servidor.

#### Scenario: Fallo de red al ajustar stock
- **WHEN** un usuario ajusta stock de un artículo normal y falla la peticion por problemas de red
- **THEN** el cliente refleja el cambio de forma optimista y guarda un comando pendiente.

#### Scenario: Fallo de red al ajustar medicamento
- **WHEN** falla la conectividad al añadir o retirar una caja física de medicamento
- **THEN** el cliente no encola un ajuste simple ni presenta la modificación como guardada.

#### Scenario: Operacion diferente de stock o favorito
- **WHEN** se intenta operar sin red sobre una capacidad no soportada por la cola offline
- **THEN** la aplicacion no promete un guardado offline completo.

### Requirement: Encolado limitado a fallos de conectividad
El cliente SHALL encolar ajustes simples de stock de artículos normales y favoritos únicamente cuando falla la conectividad, y SHALL conservar el estado anterior ante una respuesta HTTP de rechazo.

#### Scenario: Fallo de conectividad
- **WHEN** una petición de ajuste simple de artículo normal o favorito falla sin respuesta del servidor por conectividad
- **THEN** el cliente encola el comando y muestra el estado optimista como pendiente.

#### Scenario: Rechazo de servidor
- **WHEN** el servidor responde 400, 403, 404, 409 o 500 a un ajuste o favorito
- **THEN** el cliente muestra el error, no encola el comando y no presenta el cambio como guardado.

#### Scenario: Comando simple contra medicamento
- **WHEN** un cliente existente o la sincronización envía un ajuste simple de stock para un medicamento sin datos de caja física
- **THEN** el servidor lo rechaza sin alterar stock, cajas físicas ni registro de sincronización.
