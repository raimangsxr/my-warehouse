# identity-and-profile Specification

## Purpose

Define la autenticacion y recuperacion de cuentas, la persistencia de sesion, el perfil de usuario y la navegacion de personas autenticadas.

## Requirements

### Requirement: Autenticacion y recuperacion de cuenta
El sistema SHALL permitir registro, inicio de sesion y recuperacion o cambio de contraseña a una cuenta mediante los flujos existentes.

#### Scenario: Usuario solicita recuperacion de contraseña
- **WHEN** un usuario solicita recuperar su contraseña
- **THEN** el sistema ofrece el flujo de restablecimiento documentado, sin requerir un warehouse activo.

### Requirement: Token de recuperacion entregado solo por email
El sistema SHALL entregar el token de restablecimiento exclusivamente en un enlace enviado al email de la cuenta, y nunca en la respuesta de la API, la interfaz ni los registros.

#### Scenario: Solicitud para una cuenta existente
- **GIVEN** una cuenta registrada y el SMTP del sistema configurado
- **WHEN** se solicita recuperar la contraseña de ese email
- **THEN** la respuesta no contiene ningún token y la cuenta recibe un email con un enlace a `/reset-password?token=…`.

#### Scenario: Enlace de recuperacion usado
- **GIVEN** un email de recuperación recibido
- **WHEN** la persona abre el enlace y elige una contraseña nueva válida
- **THEN** la contraseña cambia, el token queda consumido y se revocan las sesiones anteriores.

#### Scenario: Pantalla de recuperacion
- **WHEN** una persona envía el formulario de recuperación
- **THEN** la interfaz muestra un mensaje neutral indicando que, si existe una cuenta con ese email, recibirá un enlace, sin mostrar ningún token.

### Requirement: Respuesta de recuperacion indistinguible
El sistema SHALL responder a toda solicitud de recuperación válida con el mismo estado y el mismo mensaje, exista o no la cuenta y se pueda o no entregar el email.

#### Scenario: Email no registrado
- **WHEN** se solicita recuperar la contraseña de un email sin cuenta
- **THEN** la respuesta tiene el mismo estado y mensaje que para una cuenta existente y no se envía ningún email.

#### Scenario: SMTP del sistema no configurado o con fallo
- **GIVEN** una cuenta registrada
- **WHEN** se solicita su recuperación sin SMTP del sistema configurado, o el envío falla
- **THEN** la respuesta es la misma que en una entrega correcta y el registro del servidor anota el fallo sin el token ni el email.

### Requirement: Un unico token de recuperacion vigente
El sistema SHALL mantener como máximo un token de restablecimiento utilizable por cuenta, de un solo uso y con caducidad de una hora.

#### Scenario: Nueva solicitud invalida la anterior
- **GIVEN** un token de recuperación aún no usado
- **WHEN** se solicita de nuevo la recuperación de la misma cuenta
- **THEN** el token anterior deja de ser válido y solo el nuevo permite restablecer la contraseña.

#### Scenario: Token caducado o reutilizado
- **WHEN** se intenta restablecer con un token usado o con más de una hora
- **THEN** el sistema rechaza el restablecimiento.

### Requirement: Sesion persistente opcional
El sistema SHALL distinguir una sesion ordinaria de la opcion explicita «Mantener sesion» y conservar el comportamiento de renovacion de credenciales asociado.

#### Scenario: Autenticacion con sesion persistente
- **WHEN** una persona inicia sesion seleccionando «Mantener sesion»
- **THEN** el sistema mantiene la sesion segun el flujo de tokens persistentes definido para esa opcion.

#### Scenario: Respuesta no autorizada sin sesion persistente
- **WHEN** una peticion autenticada recibe HTTP 401 en una sesion no persistente
- **THEN** el cliente cierra la sesion en lugar de renovarla automaticamente.

### Requirement: Perfil independiente del warehouse
El sistema SHALL permitir a una persona autenticada acceder a su perfil y modificar su nombre visible sin tener un warehouse seleccionado.

#### Scenario: Editar perfil sin warehouse seleccionado
- **GIVEN** una sesion autenticada sin warehouse activo
- **WHEN** la persona accede a `/app/profile` y cambia el nombre visible
- **THEN** el sistema guarda ese nombre y mantiene el email como dato de solo lectura.

### Requirement: Redirecciones autenticadas compatibles
El sistema SHALL proteger las rutas operativas y mantener las redirecciones documentadas para las rutas de acceso y de compatibilidad.

#### Scenario: Acceso a raiz sin autenticacion
- **WHEN** un visitante accede a la ruta raiz sin sesion
- **THEN** la aplicacion lo redirige a `/login`.

#### Scenario: Ruta antigua de warehouses
- **WHEN** un usuario accede a `/warehouses`
- **THEN** la aplicacion lo redirige a `/app/warehouses`.

### Requirement: Indicacion de robustez al crear contrasena
El registro SHALL indicar la robustez de la contraseña mientras se escribe, manteniendo como única regla obligatoria el mínimo de 8 caracteres.

#### Scenario: Contrasena corta
- **WHEN** una persona escribe una contraseña de menos de 8 caracteres al registrarse
- **THEN** el indicador la marca como demasiado corta y el formulario no permite crear la cuenta.

#### Scenario: Contrasena larga
- **WHEN** la contraseña tiene 12 caracteres o más
- **THEN** el indicador la marca como segura y el formulario permite crear la cuenta.
