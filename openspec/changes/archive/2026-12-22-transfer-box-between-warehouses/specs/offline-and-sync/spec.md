# Spec Delta

## ADDED Requirements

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
