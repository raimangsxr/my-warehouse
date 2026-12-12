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

### Requirement: Ajuste de stock atómico y auditable
El sistema SHALL confirmar conjuntamente el movimiento de stock, el evento de actividad y el cambio de sincronización de un ajuste, y SHALL aplicar un `command_id` de ajuste como máximo una vez.

#### Scenario: Ajuste confirmado
- **WHEN** un miembro ajusta stock con un `command_id` nuevo
- **THEN** se guarda exactamente un movimiento, un cambio de sincronización y un evento de actividad correspondientes.

#### Scenario: Fallo al registrar auditoría
- **WHEN** falla la persistencia del cambio de sincronización o del evento de actividad
- **THEN** el movimiento de stock tampoco queda confirmado.

#### Scenario: Reintento del mismo comando
- **WHEN** se reenvía un ajuste ya confirmado con el mismo `command_id`
- **THEN** el stock no cambia de nuevo ni se duplican sus registros.

### Requirement: Acciones masivas y papelera
El sistema SHALL ofrecer operaciones masivas documentadas sobre articulos y permitir gestionar elementos en la papelera segun la membresia.

#### Scenario: Accion masiva
- **WHEN** un usuario selecciona varios articulos en modo lote
- **THEN** puede aplicar las acciones existentes de mover, marcar favoritos o borrar al conjunto.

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
