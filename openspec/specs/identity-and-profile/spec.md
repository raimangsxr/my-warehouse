# identity-and-profile Specification

## Purpose

Define la autenticacion y recuperacion de cuentas, la persistencia de sesion, el perfil de usuario y la navegacion de personas autenticadas.

## Requirements

### Requirement: Autenticacion y recuperacion de cuenta
El sistema SHALL permitir registro, inicio de sesion y recuperacion o cambio de contraseña a una cuenta mediante los flujos existentes.

#### Scenario: Usuario solicita recuperacion de contraseña
- **WHEN** un usuario solicita recuperar su contraseña
- **THEN** el sistema ofrece el flujo de restablecimiento documentado, sin requerir un warehouse activo.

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
