# memberships-and-invitations Specification

## Purpose

Regula la pertenencia a warehouses mediante roles y permisos, asi como las invitaciones, su aceptacion y la gestion segura de miembros.

## Requirements

### Requirement: Roles por warehouse
El sistema SHALL gestionar los roles `administrator` y `contributor` independientemente para cada warehouse y aplicar la autorizacion en backend.

#### Scenario: Contribuidor usa operaciones de contenido
- **WHEN** un Contribuidor modifica cajas, articulos, stock, favoritos o lotes de un warehouse al que pertenece
- **THEN** el backend autoriza esas operaciones segun su membresia.

#### Scenario: Contribuidor solicita administracion
- **WHEN** un Contribuidor invoca una operacion reservada al Administrador
- **THEN** el backend deniega el acceso aunque la UI no presente esa accion.

### Requirement: Invitaciones con rol explicito
El sistema SHALL permitir solo al Administrador invitar miembros eligiendo un rol, utilizando Contribuidor por defecto y conservando el enlace manual de invitacion.

#### Scenario: Invitacion con SMTP no disponible
- **WHEN** un Administrador crea una invitacion sin SMTP configurado
- **THEN** el enlace manual sigue disponible y la respuesta indica el estado de entrega sin invalidar la invitacion.

### Requirement: Aceptacion segura de invitaciones
El sistema SHALL validar email normalizado, caducidad y uso unico de cada invitacion, preservando el destino al pasar por autenticacion.

#### Scenario: Invitado necesita iniciar sesion
- **WHEN** una persona sin sesion abre una URL de invitacion valida y luego se autentica
- **THEN** la aceptacion la incorpora al warehouse invitado y lo selecciona sin sobrescribir un predeterminado valido existente.

#### Scenario: Invitacion caducada
- **WHEN** se intenta aceptar una invitacion caducada
- **THEN** el sistema la rechaza sin crear una membresia.

### Requirement: Modificacion de roles con ultimo Administrador protegido
El sistema SHALL permitir cambios de roles a Administradores, impidiendo que el warehouse se quede sin ningun Administrador.

#### Scenario: Degradacion del ultimo Administrador
- **WHEN** se intenta degradar a su ultimo Administrador
- **THEN** la API responde HTTP 409 sin cambio parcial.

### Requirement: Retirada de miembros por Administradores
El sistema SHALL permitir que un Administrador retire a otro miembro de cualquier rol, sin permitir autoeliminacion por esta via ni eliminacion de la cuenta afectada.

#### Scenario: Retirar a otro Administrador
- **WHEN** un Administrador confirma la retirada de otro Administrador
- **THEN** se elimina la membresia, se revoca el acceso desde la proxima operacion autorizada y se conserva la cuenta y el contenido historico.

#### Scenario: Intento de autoeliminacion
- **WHEN** un Administrador intenta retirarse mediante la operacion de eliminar miembro
- **THEN** la API responde HTTP 409 y no altera la membresia.

#### Scenario: Objetivo no pertenece al warehouse
- **WHEN** se solicita retirar un miembro inexistente en ese warehouse
- **THEN** la API responde HTTP 404 sin cambios parciales.

### Requirement: Consistencia y auditoria de retirada
El sistema SHALL limpiar un predeterminado afectado por una retirada, registrar un unico evento atribuible y reflejar el resultado en la UI.

#### Scenario: Retirada confirmada
- **WHEN** una retirada valida finaliza con exito
- **THEN** el miembro desaparece de la lista, se invalida su predeterminado si apuntaba al warehouse y se registra un evento `member.removed`.

#### Scenario: Cancelacion de retirada
- **WHEN** la persona cancela el dialogo de confirmacion
- **THEN** se conserva la membresia sin cambios.

### Requirement: Invitar desde Miembros
La pantalla Miembros SHALL permitir a un Administrador invitar al almacén activo con email opcional y rol, mostrando el enlace manual para copiar y el estado de entrega del correo.

#### Scenario: Invitacion desde Miembros
- **WHEN** un Administrador crea una invitación desde Miembros
- **THEN** la invitación es para el almacén activo, con Contribuidor como rol por defecto, y la pantalla muestra el enlace y el estado de entrega.

#### Scenario: Invitar a otro almacen
- **GIVEN** un Administrador de dos almacenes
- **WHEN** quiere invitar al almacén que no está activo
- **THEN** cambia de almacén desde la navegación y crea la invitación desde Miembros.
