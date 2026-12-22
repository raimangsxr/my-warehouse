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

### Requirement: Pull incremental sin omisiones
La API SHALL permitir recuperar todos los cambios posteriores a `since_seq` mediante páginas finitas y SHALL devolver un cursor que nunca avance más allá del último cambio entregado.

#### Scenario: Más de una página
- **GIVEN** 501 cambios posteriores al cursor del cliente
- **WHEN** el cliente solicita cambios y sigue las páginas indicadas
- **THEN** recibe los 501 cambios una sola vez, en orden, sin saltarse el último.

#### Scenario: Interrupción entre páginas
- **GIVEN** una primera página confirmada y otra pendiente
- **WHEN** la conexión falla antes de guardar la segunda página
- **THEN** el siguiente pull reanuda desde el último cursor confirmado sin omitir cambios.

#### Scenario: Compatibilidad de cursor
- **WHEN** un consumidor existente usa `since_seq` y `last_seq`
- **THEN** esos campos mantienen su significado incremental y el nuevo indicador `has_more` informa si quedan páginas.

#### Scenario: Confirmaciones concurrentes fuera de orden
- **GIVEN** dos transacciones que generan eventos de sync en PostgreSQL, la primera con una secuencia menor aún sin confirmar
- **WHEN** la segunda confirma y un pull intenta avanzar el cursor
- **THEN** el pull espera el commit o rollback de la primera y no avanza más allá de un evento confirmado que no haya entregado.

#### Scenario: Escritores concurrentes sin bloqueo circular de sync
- **GIVEN** una transferencia y otra operación que modifican filas compartidas en distinto orden
- **WHEN** ambas generan eventos de sync
- **THEN** el mecanismo de paginación no añade un lock de productor que pueda cerrar un ciclo de espera entre esas filas.

### Requirement: Conflictos identificados por nombre
La pantalla de conflictos SHALL identificar cada conflicto por el nombre del artículo o caja afectado y resumir la diferencia entre servidor y dispositivo, mostrando los datos técnicos solo bajo demanda.

#### Scenario: Revisar un conflicto
- **WHEN** un Administrador abre Conflictos
- **THEN** cada conflicto muestra el nombre del elemento, el cambio del dispositivo frente al valor del servidor y las acciones Mantener servidor y Mantener cliente.

#### Scenario: Ver detalle tecnico
- **WHEN** el Administrador despliega «Detalles técnicos» de un conflicto
- **THEN** ve el identificador del comando, las versiones y el contenido original.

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

### Requirement: Sincronización de cajas trasladadas
El sistema SHALL publicar un traslado como baja en el feed del almacén de origen y como alta en el del destino, de forma que los dispositivos converjan tras sincronizar.

#### Scenario: Dispositivo del origen
- **WHEN** un dispositivo del almacén de origen sincroniza tras un traslado
- **THEN** retira de su copia local la caja, sus subcajas y artículos sin mostrarlos en la papelera.

#### Scenario: Dispositivo del destino
- **WHEN** un dispositivo del almacén de destino sincroniza tras un traslado
- **THEN** recibe la caja, sus subcajas y artículos como elementos de su almacén.

#### Scenario: Paginación
- **WHEN** el traslado genera más cambios que una página de sync
- **THEN** los cambios se entregan con las garantías de pull incremental sin omisiones.

### Requirement: Comandos offline contra elementos trasladados
El sistema SHALL convertir en conflicto un comando offline sobre una caja o artículo trasladado o en traslado, sin aplicarlo ni recrear datos en el almacén de origen. SHALL conservar en el origen solo los metadatos internos mínimos para identificar ese conflicto sin revelar el almacén de destino y SHALL admitir únicamente su descarte tanto en la interfaz como en la API.

#### Scenario: Comando antiguo de otro dispositivo
- **WHEN** otro dispositivo envía un ajuste de stock o favorito pendiente sobre un artículo ya trasladado
- **THEN** el comando no se aplica en ningún almacén y aparece un conflicto con el nombre del artículo y el motivo «El artículo se trasladó a otro almacén; el cambio no se aplicó».

#### Scenario: Descartar el conflicto
- **WHEN** un Administrador abre ese conflicto
- **THEN** solo puede descartarlo, porque mantener el cliente no es aplicable, y el comando se retira de la cola.

#### Scenario: API rechaza mantener cliente
- **WHEN** se envía `keep_client` a la API de resolución de un conflicto por traslado
- **THEN** la API rechaza esa resolución, conserva el conflicto abierto y no modifica datos en ninguno de los almacenes.

#### Scenario: Conflicto tardío identificado en origen
- **WHEN** llega un comando offline antiguo después de que el artículo ya no pertenezca al origen
- **THEN** el conflicto muestra su nombre usando el marcador interno del origen y no revela el almacén de destino ni exige buscar el artículo en él.
