# Spec Delta

## ADDED Requirements

### Requirement: Destino de medicamento en intake por lotes
El sistema SHALL permitir crear y revisar lotes con destino a una caja de medicamentos cuando el flujo solicita los datos obligatorios por caja física, conservando el destino y aislamiento del almacén.

#### Scenario: Seleccionar estante de medicamentos
- **WHEN** un miembro inicia un lote y elige una caja de medicamentos activa de su almacén
- **THEN** puede capturar fotos y revisar los borradores en ese destino.

#### Scenario: Caja de otro almacén o eliminada
- **WHEN** se intenta crear o confirmar un lote en una caja ajena o eliminada
- **THEN** el servidor lo rechaza sin crear artículos ni cajas físicas.

### Requirement: Datos por caja física en borrador de medicamento
Cada borrador destinado a una caja de medicamentos SHALL recoger una caducidad `MM/AAAA` válida y un nivel `mucho` o `poco` para cada caja física; su cantidad SHALL coincidir con el número de cajas declaradas.

#### Scenario: Varias cajas con fechas distintas
- **WHEN** el miembro indica tres cajas físicas para un borrador y completa sus tres fechas y niveles
- **THEN** la revisión muestra las tres cajas y la cantidad 3.

#### Scenario: Aumentar o reducir cantidad antes de guardar
- **WHEN** el miembro cambia la cantidad de un borrador de medicamento aún no guardado
- **THEN** puede añadir o quitar filas de cajas físicas sin perder los datos de las filas que conserva.

#### Scenario: Borrador incompleto
- **WHEN** una caja física del borrador carece de caducidad o contenido, o usa un mes inválido
- **THEN** el borrador se muestra como pendiente de completar y no se puede guardar.

### Requirement: Confirmación parcial de medicamentos
El sistema SHALL guardar solo los borradores de medicamentos listos y completos; por cada borrador guardado SHALL crear un artículo nuevo, sus cajas físicas y stock equivalente de forma coherente, sin duplicarlos al reintentar.

#### Scenario: Lote parcialmente completo
- **GIVEN** un lote con un borrador completo y otro sin caducidad
- **WHEN** el miembro confirma el guardado parcial
- **THEN** se guarda solo el completo y el incompleto permanece en el lote para revisión.

#### Scenario: Cantidad y caducidad próxima
- **WHEN** se guarda un borrador con tres cajas físicas que caducan en `09/2027`, `03/2027` y `01/2028`
- **THEN** el artículo nuevo tiene stock 3 y caducidad próxima `03/2027`.

#### Scenario: Reintento de confirmación
- **WHEN** se repite la confirmación de un borrador ya guardado
- **THEN** no se crean otro artículo, cajas físicas adicionales ni movimientos de stock duplicados.

#### Scenario: Borradores con el mismo nombre
- **WHEN** se guardan dos borradores llamados igual en el mismo lote
- **THEN** se crean dos artículos distintos en la caja destino, cada uno con sus propias cajas físicas.

### Requirement: Stock de borrador de medicamento ya guardado
Una vez guardado un borrador de medicamento, el sistema SHALL impedir cambios numéricos de cantidad desde el lote y SHALL dirigir al detalle del artículo para gestionar sus cajas físicas.

#### Scenario: Vista de borrador guardado
- **WHEN** un miembro consulta un borrador de medicamento guardado
- **THEN** ve su artículo resultante y un acceso a su detalle, sin control numérico editable de stock.

#### Scenario: Petición directa de cantidad
- **WHEN** un cliente envía una actualización numérica de cantidad para ese borrador guardado
- **THEN** el servidor la rechaza sin alterar stock ni cajas físicas.

### Requirement: Compatibilidad de lotes normales
El sistema SHALL conservar la captura, cantidad numérica, guardado parcial y ajuste posterior de borradores de lotes destinados a cajas normales.

#### Scenario: Lote normal existente
- **WHEN** un miembro revisa y guarda un lote con destino normal
- **THEN** puede usar su cantidad numérica y obtiene los artículos y movimientos de stock existentes sin solicitar caducidad ni contenido.
