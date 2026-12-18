# Spec Delta

## MODIFIED Requirements

### Requirement: Etiqueta QR generada sin servicios externos
El sistema SHALL generar el código QR de la etiqueta imprimible de una caja en el propio cliente, sin enviar su token a servicios de terceros. Las etiquetas nuevas SHALL codificar un enlace HTTPS del mismo origen a esa caja.

#### Scenario: Imprimir etiqueta
- **WHEN** un miembro imprime la etiqueta de una caja
- **THEN** la etiqueta muestra el nombre, el código corto y un QR que abre esa caja, y no se realiza ninguna petición a un dominio externo.

#### Scenario: Contenido del QR nuevo
- **WHEN** una persona lee con una cámara externa una etiqueta recién impresa
- **THEN** el QR ofrece abrir un enlace HTTPS del origen de la aplicación hacia esa caja.

#### Scenario: Etiqueta ya impresa
- **WHEN** una persona lee una etiqueta antigua que codifica solo un token
- **THEN** puede identificarla desde Escanear dentro de la aplicación; para abrirla desde la cámara externa debe imprimir una etiqueta nueva.
