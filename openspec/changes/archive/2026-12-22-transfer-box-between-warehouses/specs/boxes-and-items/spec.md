# Spec Delta

## ADDED Requirements

### Requirement: Fotos de artículos trasladados
El sistema SHALL servir la foto de un artículo trasladado solo a miembros vigentes de su almacén actual y SHALL dejar de servir sus rutas del almacén de origen en cuanto termina el traslado.

#### Scenario: Vista previa de una foto recién subida
- **WHEN** una persona sube una foto antes de guardarla en un artículo
- **THEN** quien la subió conserva una vista previa temporal y el acceso queda disponible a los miembros del almacén cuando el artículo la referencia.

#### Scenario: URL antigua del origen
- **WHEN** un miembro del origen solicita la URL de foto que tenía un artículo antes del traslado
- **THEN** el servidor no entrega la imagen desde esa URL aunque los bytes antiguos sigan temporalmente en disco.

#### Scenario: Ruta compartida con artículo que permanece en origen
- **WHEN** una foto del artículo trasladado compartía ruta con la de otro artículo que permanece en origen
- **THEN** el artículo que permanece conserva su foto mediante una ruta distinta y la ruta antigua deja de autorizarse al confirmar el traslado.

#### Scenario: Miembro del destino
- **WHEN** un miembro del destino abre el artículo trasladado
- **THEN** ve su foto servida desde el almacén de destino.
