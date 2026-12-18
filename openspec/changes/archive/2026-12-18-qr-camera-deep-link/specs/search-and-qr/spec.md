# Spec Delta

## MODIFIED Requirements

### Requirement: Identificacion de cajas por QR
El sistema SHALL permitir localizar cajas mediante escaneo cuando el navegador lo soporte o entrada manual del codigo corto o token. El escáner integrado SHALL aceptar tanto el token de etiquetas anteriores como el enlace de etiquetas nuevas del mismo origen, sin alterar sus acciones tras identificar la caja.

#### Scenario: Lectura QR no disponible
- **WHEN** el navegador no puede leer automaticamente un QR
- **THEN** la persona puede introducir manualmente el codigo identificador de caja.

#### Scenario: Codigo corto ambiguo
- **WHEN** un codigo corto identifica ambiguamente mas de una caja
- **THEN** la API responde HTTP 409 en lugar de seleccionar arbitrariamente.

#### Scenario: Escaneo interno de etiqueta antigua
- **WHEN** una persona escanea en la pantalla Escanear un QR anterior que contiene solo el token
- **THEN** ve la tarjeta de caja encontrada con sus acciones actuales.

#### Scenario: Escaneo interno de enlace nuevo
- **WHEN** una persona escanea en la pantalla Escanear un QR nuevo con un enlace de caja del mismo origen
- **THEN** ve la misma tarjeta de caja encontrada y puede abrirla o crear un lote allí.

#### Scenario: Enlace externo no reconocido
- **WHEN** el escáner interno recibe una URL ajena o una ruta que no identifica una caja
- **THEN** informa que el QR no es válido y no navega al destino externo.

### Requirement: Continuidad de deep links de QR
El sistema SHALL conservar el destino de un enlace de caja durante el inicio de sesion y, una vez autorizada la persona, abrir el detalle de la caja accesible correspondiente.

#### Scenario: Enlace profundo sin autenticar
- **WHEN** una persona no autenticada abre un deep link de caja
- **THEN** tras autenticarse puede continuar hasta el destino previsto.

#### Scenario: Escaneo externo autenticado
- **WHEN** una persona autenticada abre el enlace HTTPS de una etiqueta nueva con la cámara externa
- **THEN** llega directamente al detalle de esa caja y puede consultar su contenido sin pasar por la tarjeta de escaneo.

#### Scenario: Caja de otro almacén accesible
- **WHEN** el enlace identifica una caja de otro almacén del que la persona es miembro
- **THEN** la aplicación selecciona ese almacén y abre el detalle de esa caja.

#### Scenario: Caja sin acceso o inexistente
- **WHEN** el enlace identifica una caja sin permiso o que ya no existe
- **THEN** la aplicación muestra un error comprensible y no revela su contenido.

#### Scenario: Apertura desde la cámara del dispositivo
- **WHEN** el usuario abre el enlace QR externo en un dispositivo con la PWA instalada
- **THEN** el detalle se muestra en la PWA si el sistema la asocia al enlace según la elección del usuario, o en la aplicación web del navegador en caso contrario.
