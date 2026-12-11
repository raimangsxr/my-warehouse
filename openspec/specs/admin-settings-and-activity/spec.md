# admin-settings-and-activity Specification

## Purpose

Establece los permisos para las operaciones administrativas de cada warehouse, la consulta de actividad y papelera, y los flujos de configuracion y envio de correo.

## Requirements

### Requirement: Operaciones administrativas protegidas
El sistema SHALL reservar a Administradores la configuracion de un warehouse, exportacion/importacion, conflictos e invitar o gestionar miembros.

#### Scenario: Contribuidor solicita importacion de warehouse
- **WHEN** un Contribuidor intenta importar datos mediante la API de administracion
- **THEN** el backend deniega la operacion sobre ese warehouse.

### Requirement: Actividad y papelera accesibles a miembros
El sistema SHALL permitir que los miembros consulten la actividad y la papelera del warehouse al que pertenecen.

#### Scenario: Contribuidor consulta actividad
- **WHEN** un Contribuidor autenticado abre la actividad de su warehouse
- **THEN** puede consultar los eventos permitidos por su membresia.

### Requirement: Configuracion SMTP por warehouse
El sistema SHALL admitir configuracion SMTP independiente por warehouse con los modos de seguridad `starttls`, `ssl` y `none`.

#### Scenario: Administrador configura SMTP
- **WHEN** un Administrador guarda la configuracion SMTP de su warehouse
- **THEN** el sistema aplica esa configuracion para los envios correspondientes a dicho warehouse.

### Requirement: Prueba SMTP de entrega real
El sistema SHALL considerar satisfactoria una prueba SMTP solo cuando el servidor acepta realmente el mensaje de prueba, sin filtrar secretos en los errores.

#### Scenario: Servidor SMTP rechaza el mensaje
- **WHEN** el servidor SMTP falla o rechaza el mensaje de prueba
- **THEN** la API comunica una categoria de error sin exponer credenciales y no indica exito.

### Requirement: Invitacion conservada ante error de entrega
El sistema SHALL mantener el enlace de invitacion utilizable aunque falle su envio SMTP, sin prometer reintentos automaticos.

#### Scenario: Error de entrega de invitacion
- **WHEN** falla el envio del email de invitacion
- **THEN** se conserva la invitacion con enlace manual y se comunica el estado `failed`.

### Requirement: Exportacion e importacion controladas
El sistema SHALL ofrecer exportacion e importacion JSON del warehouse exclusivamente a Administradores.

#### Scenario: Administrador usa importacion
- **WHEN** un Administrador solicita importar JSON para su warehouse
- **THEN** se permite el flujo documentado sujeto a validacion y autorizacion del backend.
