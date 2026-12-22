# Spec Delta

## MODIFIED Requirements

### Requirement: Online-first con cola offline limitada
El sistema SHALL operar principalmente con red y limitar la cola offline del cliente a ajustes simples de stock y ajustes directos de stock de artículos normales, y a cambios de favoritos, que fallen por problemas de conectividad. Las altas y retiradas de cajas físicas de medicamentos SHALL requerir confirmación del servidor.

#### Scenario: Fallo de red al ajustar stock
- **WHEN** un usuario ajusta stock de un artículo normal y falla la peticion por problemas de red
- **THEN** el cliente refleja el cambio de forma optimista y guarda un comando pendiente.

#### Scenario: Fallo de red al fijar stock directamente
- **WHEN** un usuario fija directamente el stock de un artículo normal y falla la petición por problemas de red
- **THEN** el cliente muestra el valor fijado como pendiente y guarda un comando con el mismo `command_id` de la petición inicial, el valor objetivo y el stock confirmado que veía al abrir la edición.

#### Scenario: Respuesta perdida tras aplicar el ajuste directo
- **WHEN** el servidor aplica `stock.set` pero el dispositivo pierde la respuesta y reenvía el comando al sincronizar
- **THEN** el servidor reconoce el mismo `command_id`, confirma el resultado original y no crea un conflicto ni duplica el ajuste.

#### Scenario: Fallo de red al ajustar medicamento
- **WHEN** falla la conectividad al añadir o retirar una caja física de medicamento
- **THEN** el cliente no encola un ajuste simple ni presenta la modificación como guardada.

#### Scenario: Operacion diferente de stock o favorito
- **WHEN** se intenta operar sin red sobre una capacidad no soportada por la cola offline
- **THEN** la aplicacion no promete un guardado offline completo.

### Requirement: Encolado limitado a fallos de conectividad
El cliente SHALL encolar ajustes simples o directos de stock de artículos normales y favoritos únicamente cuando falla la conectividad, y SHALL conservar el estado anterior ante una respuesta HTTP de rechazo.

#### Scenario: Fallo de conectividad
- **WHEN** una petición de ajuste simple o directo de artículo normal o de favorito falla sin respuesta del servidor por conectividad
- **THEN** el cliente encola el comando y muestra el estado optimista como pendiente.

#### Scenario: Rechazo de servidor
- **WHEN** el servidor responde 400, 403, 404, 409 o 500 a un ajuste o favorito
- **THEN** el cliente muestra el error, no encola el comando y no presenta el cambio como guardado.

#### Scenario: Comando simple contra medicamento
- **WHEN** un cliente existente o la sincronización envía un ajuste simple o directo de stock para un medicamento sin datos de caja física
- **THEN** el servidor lo rechaza sin alterar stock, cajas físicas ni registro de sincronización.

## ADDED Requirements

### Requirement: Conflicto de ajuste directo de stock obsoleto
El sistema SHALL convertir en conflicto un ajuste directo de stock sincronizado cuyo stock esperado ya no coincide con el vigente, sin aplicar una diferencia calculada sobre un valor obsoleto.

#### Scenario: Stock cambiado mientras el dispositivo estaba sin conexión
- **GIVEN** un ajuste directo pendiente que fija 300 unidades sobre un stock esperado de 12
- **WHEN** se sincroniza y el stock vigente es 15
- **THEN** no se modifica el stock y aparece un conflicto identificado por el nombre del artículo con el valor del servidor (15) y el del dispositivo (fijar 300).

#### Scenario: Resolver el conflicto
- **WHEN** un Administrador elige Mantener cliente o Mantener servidor en ese conflicto
- **THEN** Mantener cliente fija el stock en 300 con un único ajuste por la diferencia respecto al stock vigente en ese momento, y Mantener servidor descarta el comando sin cambiar el stock.

#### Scenario: Stock sin cambios
- **WHEN** se sincroniza el ajuste directo pendiente y el stock vigente coincide con el esperado
- **THEN** se aplica una sola vez y el cliente retira el comando confirmado.
