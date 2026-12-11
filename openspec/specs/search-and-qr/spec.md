# search-and-qr Specification

## Purpose

Define la busqueda y el filtrado de articulos, las etiquetas y la identificacion y navegacion a cajas mediante codigos QR y enlaces directos.

## Requirements

### Requirement: Busqueda y filtros de articulos
El sistema SHALL ofrecer busqueda en tiempo real de articulos y filtros visibles para favoritos y stock agotado.

#### Scenario: Busqueda en Home
- **WHEN** una persona escribe una consulta en Home
- **THEN** la busqueda se actualiza de forma diferida, conforme al debounce de 300 ms documentado.

#### Scenario: Filtrar articulos sin stock
- **WHEN** una persona activa el filtro de stock igual a cero
- **THEN** la vista presenta articulos que cumplen ese criterio.

### Requirement: Nube de etiquetas
El sistema SHALL ofrecer una nube de etiquetas ponderada por frecuencia para descubrir articulos.

#### Scenario: Consultar nube de tags
- **WHEN** una persona abre la vista de exploracion de etiquetas
- **THEN** el sistema presenta etiquetas en funcion de su frecuencia de aparicion en los articulos.

### Requirement: Identificacion de cajas por QR
El sistema SHALL permitir localizar cajas mediante escaneo cuando el navegador lo soporte o entrada manual del codigo corto o token.

#### Scenario: Lectura QR no disponible
- **WHEN** el navegador no puede leer automaticamente un QR
- **THEN** la persona puede introducir manualmente el codigo identificador de caja.

#### Scenario: Codigo corto ambiguo
- **WHEN** un codigo corto identifica ambiguamente mas de una caja
- **THEN** la API responde HTTP 409 en lugar de seleccionar arbitrariamente.

### Requirement: Continuidad de deep links de QR
El sistema SHALL conservar el destino de un enlace de caja durante el inicio de sesion.

#### Scenario: Enlace profundo sin autenticar
- **WHEN** una persona no autenticada abre un deep link de caja
- **THEN** tras autenticarse puede continuar hasta el destino previsto.
