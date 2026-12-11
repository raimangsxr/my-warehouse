# boxes-and-items Specification

## Purpose

Describe la jerarquia de cajas, la gestion de articulos y favoritos, los movimientos de stock, las operaciones masivas y la papelera.

## Requirements

### Requirement: Jerarquia de cajas y caja de entrada
El sistema SHALL organizar las cajas en una jerarquia navegable y crear una caja de entrada protegida al crear cada warehouse.

#### Scenario: Warehouse nuevo
- **WHEN** se crea un warehouse
- **THEN** el sistema incorpora una caja «Entrada de mercancias» que no puede eliminarse.

#### Scenario: Cambiar jerarquia de cajas
- **WHEN** un miembro edita la posicion de una caja
- **THEN** puede seleccionar su caja padre sin depender de arrastrar y soltar.

### Requirement: Navegacion y recuentos de cajas
El sistema SHALL presentar el arbol de cajas con recuentos recursivos, breadcrumbs y acceso a los articulos contenidos.

#### Scenario: Abrir detalle de caja anidada
- **WHEN** un miembro abre una caja anidada
- **THEN** ve breadcrumbs navegables, busqueda recursiva y acciones con contexto de esa caja.

### Requirement: Articulos con metadatos y favoritos
El sistema SHALL permitir a los miembros gestionar articulos de una caja con foto opcional, etiquetas, alias y favorito propio de cada usuario.

#### Scenario: Marcar favorito
- **WHEN** un miembro marca un articulo como favorito
- **THEN** esa preferencia se aplica para el miembro sin asumir que todos los usuarios la comparten.

### Requirement: Stock derivado de movimientos
El sistema SHALL calcular las unidades de articulo a partir de movimientos de stock, incluyendo ajustes de una unidad y altas de cantidades por lote.

#### Scenario: Ajuste en la ficha de articulo
- **WHEN** un miembro pulsa aumentar o disminuir stock en una unidad
- **THEN** el sistema registra un ajuste y refleja la cantidad resultante.

#### Scenario: Guardar entrada de lote
- **WHEN** se confirma un draft con una cantidad definida
- **THEN** el stock del articulo refleja el movimiento correspondiente a esa cantidad.

### Requirement: Acciones masivas y papelera
El sistema SHALL ofrecer operaciones masivas documentadas sobre articulos y permitir gestionar elementos en la papelera segun la membresia.

#### Scenario: Accion masiva
- **WHEN** un usuario selecciona varios articulos en modo lote
- **THEN** puede aplicar las acciones existentes de mover, marcar favoritos o borrar al conjunto.
