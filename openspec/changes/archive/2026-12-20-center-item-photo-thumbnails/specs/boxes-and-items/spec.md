# Spec Delta

## ADDED Requirements

### Requirement: Encuadre centrado de fotos de artículo
El sistema SHALL centrar las fotos de artículo dentro de sus marcos de miniatura en lista y tarjetas. Cuando la proporción exija recorte para llenar el marco, SHALL repartirlo por igual entre los dos extremos del eje recortado. En la vista de detalle SHALL mostrar la foto completa y centrada, sin recortar contenido.

#### Scenario: Foto vertical en lista de escritorio
- **GIVEN** un artículo con una foto vertical más alta que su miniatura
- **WHEN** un miembro ve la lista de escritorio
- **THEN** la miniatura muestra el centro de la foto y recorta la misma cantidad por arriba y por abajo

#### Scenario: Foto vertical en tarjeta de escritorio
- **GIVEN** un artículo con una foto vertical más alta que su tarjeta
- **WHEN** un miembro ve las tarjetas de escritorio
- **THEN** la foto queda centrada y el recorte superior e inferior es simétrico

#### Scenario: Foto vertical en fila móvil
- **GIVEN** un artículo con una foto vertical más alta que su miniatura
- **WHEN** un miembro ve la fila en móvil normal o compacto
- **THEN** la miniatura queda centrada y el recorte superior e inferior es simétrico

#### Scenario: Foto en detalle del artículo
- **GIVEN** un artículo con una foto vertical
- **WHEN** un miembro abre su detalle en escritorio o móvil
- **THEN** la foto se muestra completa, centrada dentro de su marco y sin cortar el borde inferior

#### Scenario: Foto en vista rápida
- **GIVEN** un artículo con una foto vertical
- **WHEN** un miembro abre la vista rápida desde su miniatura con ratón, teclado o tacto según el dispositivo
- **THEN** la foto se muestra completa y centrada, sin cortar el borde inferior
