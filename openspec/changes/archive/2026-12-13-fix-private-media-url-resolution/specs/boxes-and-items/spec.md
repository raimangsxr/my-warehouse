# Spec Delta

## MODIFIED Requirements

### Requirement: Entrega privada de fotos de warehouse
El sistema SHALL entregar las fotos almacenadas de un warehouse únicamente a usuarios autenticados con membresía vigente en ese warehouse, con independencia de que conozcan la URL.

#### Scenario: Miembro solicita foto
- **GIVEN** una foto almacenada en un warehouse accesible
- **WHEN** un miembro vigente la solicita
- **THEN** obtiene la imagen.

#### Scenario: Usuario ajeno o retirado solicita foto
- **GIVEN** una foto almacenada en un warehouse privado
- **WHEN** una persona sin membresía vigente la solicita, aunque conozca la URL
- **THEN** el servidor deniega el contenido.

#### Scenario: URL histórica de foto
- **GIVEN** un artículo con una URL de foto creada antes de este cambio
- **WHEN** un miembro vigente abre el artículo
- **THEN** puede ver la foto sin migrar el archivo almacenado.

#### Scenario: Cliente carga una URL histórica por la ruta privada
- **GIVEN** un miembro vigente abre un artículo cuya foto usa una URL propia del warehouse bajo `/media/{warehouse_id}/...`
- **WHEN** la tarjeta, fila o vista de detalle carga la foto
- **THEN** el cliente solicita los bytes por `/api/private-media/{warehouse_id}/...` con la sesión vigente, muestra la imagen y no solicita el binario directamente por `/media/...`.

#### Scenario: URL histórica con origen anterior
- **GIVEN** un artículo contiene una URL interna `/media/{warehouse_id}/...` con un host o protocolo distinto al de la aplicación actual
- **WHEN** un miembro vigente carga la foto
- **THEN** el cliente usa la ruta `/api/private-media/{warehouse_id}/...` y muestra la imagen sin solicitar el binario al origen histórico ni a `/media/...`.

#### Scenario: URL externa de imagen
- **GIVEN** un artículo contiene una URL de imagen externa que no identifica media del warehouse
- **WHEN** un miembro carga la foto
- **THEN** el cliente conserva la URL externa.

#### Scenario: Anónimo solicita foto
- **WHEN** una persona sin sesión solicita una foto privada
- **THEN** el servidor deniega el contenido.

#### Scenario: Ruta manipulada o inexistente
- **WHEN** un miembro solicita una ruta que sale del warehouse, una variante ajena o un recurso inexistente
- **THEN** el servidor no entrega ningún archivo.
