# Spec Delta

## ADDED Requirements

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
