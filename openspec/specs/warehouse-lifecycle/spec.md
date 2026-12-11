# warehouse-lifecycle Specification

## Purpose

Define la seleccion del warehouse activo y predeterminado, la creacion y eliminacion autorizadas y la visualizacion de datos de resumen.

## Requirements

### Requirement: Seleccion activa separada del predeterminado
El sistema SHALL distinguir el warehouse activo en un dispositivo del warehouse predeterminado almacenado para la cuenta.

#### Scenario: Cambio del warehouse activo
- **WHEN** una persona cambia de warehouse en la interfaz
- **THEN** cambia su seleccion activa sin modificar su preferencia predeterminada, salvo accion explicita.

### Requirement: Resolucion segura del predeterminado
El sistema SHALL entrar en el warehouse predeterminado accesible y recuperar una preferencia invalida mediante la regla de antiguedad de membresia documentada.

#### Scenario: Predeterminado deja de ser accesible
- **WHEN** un usuario inicia sesion sin redirect explicito y su predeterminado no es accesible
- **THEN** el sistema elige su membresia mas antigua, con desempate determinista por id, la persiste y muestra aviso si sustituyo una preferencia invalida.

#### Scenario: Usuario sin membresias
- **WHEN** un usuario no tiene warehouses accesibles
- **THEN** la aplicacion le presenta `/app/warehouses`.

### Requirement: Creacion de warehouse con autorizacion
El sistema SHALL permitir crear un primer warehouse sin membresias previas y limitar nuevas creaciones segun el rol del solicitante.

#### Scenario: Primera creacion
- **WHEN** una persona sin membresias crea su primer warehouse
- **THEN** queda como Administrador y el warehouse se establece como activo y predeterminado.

#### Scenario: Usuario exclusivamente Contribuidor intenta crear
- **WHEN** una persona con membresias exclusivamente de Contribuidor intenta crear otro warehouse
- **THEN** la API responde HTTP 403 y no crea datos parciales.

### Requirement: Borrado protegido de warehouses
El sistema SHALL permitir borrar un warehouse solo a sus Administradores con confirmacion exacta y sin procesos de intake activos que bloqueen la operacion.

#### Scenario: Borrado con confirmacion valida
- **WHEN** un Administrador envia `DELETE /api/warehouses/{warehouse_id}` con el nombre exacto de confirmacion y no hay lotes procesandose
- **THEN** se elimina el warehouse y sus datos asociados y se invalidan las referencias de seleccion y datos offline correspondientes.

#### Scenario: Borrado por Contribuidor
- **WHEN** un Contribuidor intenta borrar el warehouse mediante API
- **THEN** recibe HTTP 403 sin borrado.

#### Scenario: Lote de intake procesandose
- **WHEN** se solicita el borrado y existe un lote con `status=processing`
- **THEN** el sistema responde HTTP 409 sin borrar el warehouse.

#### Scenario: Fallo al borrar archivos asociados
- **WHEN** falla la eliminacion de media durante el borrado del warehouse
- **THEN** la API responde con error y el warehouse permanece intacto.

### Requirement: Visibilidad de resumen del warehouse
El sistema SHALL mostrar a sus miembros resúmenes de warehouses accesibles, restringiendo los correos de miembros al rol Administrador del warehouse correspondiente.

#### Scenario: Contribuidor consulta resumen
- **WHEN** un Contribuidor consulta el resumen de un warehouse accesible
- **THEN** ve agregados y roles sin acceder a los emails reservados al Administrador.
