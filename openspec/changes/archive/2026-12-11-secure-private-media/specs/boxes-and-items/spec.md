# Spec Delta

## ADDED Requirements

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

#### Scenario: Anónimo solicita foto
- **WHEN** una persona sin sesión solicita una foto privada
- **THEN** el servidor deniega el contenido.

#### Scenario: Ruta manipulada o inexistente
- **WHEN** un miembro solicita una ruta que sale del warehouse, una variante ajena o un recurso inexistente
- **THEN** el servidor no entrega ningún archivo.

### Requirement: Límite efectivo en subida individual de fotos
La API SHALL rechazar fotos individuales superiores a 10 MiB sin leer el archivo completo en memoria para decidir el rechazo.

#### Scenario: Foto dentro del límite
- **WHEN** un miembro sube una foto válida de 10 MiB o menos
- **THEN** la API conserva el comportamiento de alta de foto.

#### Scenario: Foto sobre el límite
- **WHEN** un miembro sube una foto superior a 10 MiB
- **THEN** la API la rechaza sin guardar un archivo parcial utilizable.
