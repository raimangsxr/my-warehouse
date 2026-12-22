# ai-and-intake Specification

## Purpose

Define the user-facing title for intake batches so unnamed batches remain easy to recognize without exposing their technical identifiers.

## Requirements

### Requirement: Título neutral para lotes sin nombre
El sistema SHALL mostrar el nombre no vacío del lote cuando exista. Si falta o solo contiene espacios, el sistema SHALL mostrar la etiqueta localizada `Lote sin nombre` en la interfaz española; el título visible SHALL NOT exponer el identificador técnico del lote.

#### Scenario: Lote con nombre
- **WHEN** una persona abre el listado o el detalle de un lote cuyo nombre contiene texto
- **THEN** el título muestra el nombre del lote
- **AND** no lo sustituye por la etiqueta de lote sin nombre

#### Scenario: Nombre ausente o en blanco en el listado
- **WHEN** una persona consulta el listado y el nombre del lote es nulo, vacío o solo contiene espacios
- **THEN** el título muestra `Lote sin nombre`
- **AND** el título no muestra el identificador técnico del lote

#### Scenario: Nombre ausente o en blanco en el detalle
- **WHEN** una persona abre el detalle de un lote cuyo nombre es nulo, vacío o solo contiene espacios
- **THEN** el título muestra `Lote sin nombre`
- **AND** el título no muestra el identificador técnico del lote

#### Scenario: Confirmación de borrado de un lote sin nombre
- **WHEN** una persona inicia el borrado desde el listado o el detalle de un lote cuyo nombre es nulo, vacío o solo contiene espacios
- **THEN** el texto de confirmación identifica el lote con `Lote sin nombre`
- **AND** no incluye el identificador técnico del lote como nombre visible

### Requirement: Crear borrador desde una foto
El sistema SHALL permitir preparar un borrador de articulo a partir de una foto antes de su alta definitiva.

#### Scenario: Flujo de foto individual
- **WHEN** un miembro aporta una foto individual
- **THEN** puede revisar el draft generado antes de crear el articulo.

### Requirement: Enriquecimiento de articulos con fallback
El sistema SHALL intentar enriquecer tags y alias mediante IA cuando esta habilitada y mantener el fallback heuristico documentado para creacion, edicion y foto individual.

#### Scenario: Falla el enriquecimiento en un articulo
- **WHEN** falla toda la cadena de modelos al enriquecer un articulo individual
- **THEN** se aplica el mecanismo heuristico previsto en lugar de bloquear la operacion.

### Requirement: Captura de intake por lotes
El sistema SHALL permitir capturar varias fotos, revisar borradores y confirmar los articulos procesados por lote.

#### Scenario: Procesamiento de lote
- **WHEN** un miembro inicia un lote de intake con fotos
- **THEN** puede seguir los estados Procesando, Listo, Revisar, Sin identificar y Guardado, y confirmar los drafts validos.

#### Scenario: Fallo de IA en intake
- **WHEN** falla la generacion de un draft del lote sin una alternativa IA valida
- **THEN** el draft queda en estado de error y no se sustituye por un resultado heuristico no-IA.

#### Scenario: Revision agrupada por estado
- **WHEN** un miembro revisa un lote
- **THEN** ve los borradores en una cuadrícula filtrable por estado (Todos, Procesando, Listos, Revisar, Sin identificar, Guardados) con el número de cada estado, y un editor del borrador seleccionado.

#### Scenario: Aviso unico de IA
- **GIVEN** varios borradores del lote no se pudieron identificar por un mismo problema de IA
- **WHEN** el miembro abre el lote
- **THEN** ve un único aviso con el número de fotos afectadas y la acción «Reprocesar», en lugar de repetir el error en cada borrador.

#### Scenario: Completar un borrador a mano
- **WHEN** un miembro escribe el nombre de un borrador en estado Revisar o Sin identificar y pulsa «Marcar como listo»
- **THEN** el borrador pasa a Listo y cuenta para el guardado.

### Requirement: Identificar caja destino del lote
El sistema SHALL mostrar la caja destino junto al lote cuando existe un nombre legible, sin inventar informacion cuando no exista.

#### Scenario: Nombre de caja no disponible
- **WHEN** no se dispone del nombre de caja destino de un lote
- **THEN** el listado conserva el lote y sus acciones sin mostrar un identificador tecnico ni inventar un nombre.

### Requirement: Navegacion explicita en lotes
El sistema SHALL ofrecer navegacion directa desde el detalle de lote hacia el listado y desde el listado hacia su contexto de origen.

#### Scenario: Lote abierto desde una caja
- **WHEN** una persona abre el listado de lotes con un `boxId` de contexto
- **THEN** ve un retorno explicito a esa caja, sin depender del historial del navegador.

#### Scenario: Lotes sin caja de contexto
- **WHEN** una persona abre el listado sin un `boxId` de contexto
- **THEN** el retorno explicito lleva a Inicio.

### Requirement: Guardado contextual del lote
El detalle del lote SHALL indicar en la acción de guardar si el guardado será completo, parcial o no disponible, y SHALL guardar únicamente los borradores listos.

#### Scenario: Todo listo
- **GIVEN** todos los borradores pendientes del lote están listos
- **WHEN** se muestra la acción de guardar
- **THEN** aparece en verde como «Guardar los N artículos en {caja}».

#### Scenario: Guardado parcial
- **GIVEN** hay borradores listos y otros procesándose, por revisar o sin identificar
- **WHEN** se muestra la acción de guardar
- **THEN** aparece en ámbar como «Guardar R de M (parcial)» e indica que los borradores que requieren atención se quedarán en el lote.

#### Scenario: Nada listo
- **GIVEN** ningún borrador pendiente está listo
- **WHEN** se muestra la acción de guardar
- **THEN** aparece deshabilitada con un texto que indica que no hay nada listo.

#### Scenario: Resultado de un guardado parcial
- **WHEN** el miembro confirma un guardado parcial
- **THEN** se crean los artículos de los borradores listos en la caja destino y los demás borradores permanecen en el lote con su estado.

### Requirement: Intake por lotes solo en cajas normales
El sistema SHALL impedir que un lote de intake se cree, redirija o confirme con destino a una caja de medicamentos mientras ese flujo no solicite los datos de cada caja física.

#### Scenario: Selección de destino
- **GIVEN** el flujo de lote todavía no solicita caducidad y contenido por caja física
- **WHEN** un miembro elige el destino de un lote de intake
- **THEN** no puede seleccionar una caja de medicamentos.

#### Scenario: Petición directa o destino cambiado
- **GIVEN** el flujo de lote todavía no solicita caducidad y contenido por caja física
- **WHEN** la API recibe un lote dirigido a una caja de medicamentos o se intenta confirmar uno cuyo destino pasó a ser incompatible
- **THEN** rechaza la operación sin crear artículos, stock ni cajas físicas parcialmente.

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

### Requirement: Entrada unificada de cajas físicas en borradores
Cada caja física de un borrador de medicamento SHALL recoger su caducidad con el mismo campo `MM/AAAA` con máscara, rango y aviso de fecha pasada que el alta individual, y su contenido con el mismo selector segmentado `Mucho | Poco`, sin desplegables de mes ni de contenido.

#### Scenario: Completar una caja del borrador
- **WHEN** un miembro escribe `032027` en la caducidad de una caja física del borrador y pulsa «Mucho»
- **THEN** la caja muestra `03/2027` y contenido `Mucho`, y cuenta como completa.

#### Scenario: Fecha fuera de rango en el borrador
- **GIVEN** el año actual es 2027
- **WHEN** un miembro introduce `03/2040` en una caja física del borrador
- **THEN** la caja indica el error y el borrador sigue pendiente de completar.

#### Scenario: Borrador en móvil compacto
- **GIVEN** una pantalla de 320×640
- **WHEN** un miembro edita las cajas físicas de un borrador de medicamento
- **THEN** el campo de caducidad, el selector de contenido y la acción de quitar caja son visibles y utilizables sin desplazamiento horizontal.

### Requirement: Editor de borrador utilizable durante reprocesado
El sistema SHALL mantener el editor de borrador desplazable y cerrable mientras se reprocesa por título, SHALL bloquear la edición del borrador hasta que el reprocesado termine y SHALL mostrar el resultado o un error recuperable sin dejar bloqueada la interfaz.

#### Scenario: Reprocesado en móvil
- **WHEN** una persona inicia el reprocesado por título desde el editor de un lote en móvil de 390 o 320 píxeles
- **THEN** ve un indicador de progreso, los campos y acciones de edición del borrador aparecen deshabilitados, y puede desplazarse por el editor y cerrarlo con el botón o el fondo durante la espera y después del resultado.

#### Scenario: Cerrar durante el reprocesado
- **WHEN** la persona cierra el editor mientras el reprocesado sigue en curso
- **THEN** el reprocesado continúa, la tarjeta del borrador en el lote indica que se está procesando y muestra el borrador actualizado al terminar, y al reabrir el editor refleja el estado vigente.

#### Scenario: Fin del reprocesado
- **WHEN** termina el reprocesado con éxito
- **THEN** el editor abierto muestra el borrador actualizado y la edición vuelve a estar disponible.

#### Scenario: Error de reprocesado
- **WHEN** falla el guardado previo o el inicio del reprocesado
- **THEN** aparece un error comprensible, el borrador conserva los datos editados, la edición vuelve a estar disponible y el editor se puede cerrar y reabrir.

#### Scenario: Error después de iniciar el reprocesado
- **WHEN** falla el trabajo de reprocesado después de iniciarse, con el editor abierto o cerrado
- **THEN** la tarjeta del lote y el editor abierto o reabierto muestran el error, dejan de indicar progreso y permiten reintentar sin mantener bloqueada la edición.

#### Scenario: Reprocesado en escritorio
- **WHEN** una persona reprocesa por título desde el panel de escritorio
- **THEN** la acción indica su progreso, bloquea la edición de ese borrador, mantiene la navegación utilizable y termina con el borrador actualizado o un error recuperable.

### Requirement: Selección diferenciada de cámara y galería
El sistema SHALL ofrecer acciones distinguibles «Hacer foto» y «Elegir de galería» en la captura de lotes y en la foto del alta individual de artículo.

#### Scenario: Galería en móvil
- **WHEN** una persona pulsa «Elegir de galería» en un lote o en el alta individual desde un móvil
- **THEN** se abre el selector de imágenes existentes del dispositivo sin abrir directamente la cámara, y en el lote puede añadir una o varias fotos.

#### Scenario: Cámara en móvil
- **WHEN** una persona pulsa «Hacer foto» en un móvil compatible
- **THEN** puede capturar una foto y añadirla al lote o usarla en el alta individual.

#### Scenario: Archivo en escritorio
- **WHEN** una persona pulsa «Elegir de galería» desde un escritorio
- **THEN** puede elegir archivos de imagen y ver su estado de carga o previsualización.

### Requirement: Cantidad directa de borrador normal
El sistema SHALL permitir editar directamente la cantidad de un borrador de artículo normal con un entero entre 1 y 9999, con la misma interacción que la edición directa de stock, sin repetir pulsaciones de incremento.

#### Scenario: Cambiar 1 por 300
- **WHEN** una persona activa el número de cantidad del borrador, escribe 300 y confirma la edición en escritorio o móvil
- **THEN** el borrador muestra 300 y, al guardar el borrador, el artículo se crea con ese stock.

#### Scenario: Valor inválido
- **WHEN** la persona introduce un valor no entero, menor que 1 o mayor que 9999
- **THEN** el sistema indica el rango 1–9999 y no guarda una cantidad inválida.

#### Scenario: Medicamento
- **WHEN** el borrador corresponde a un medicamento con cajas físicas individuales
- **THEN** conserva su edición por cajas físicas y no ofrece una cantidad directa que la contradiga.

#### Scenario: Nota destacada en el borrador
- **WHEN** una persona revisa un borrador de lote
- **THEN** puede escribir una nota destacada opcional, que la IA no rellena, y el artículo guardado la conserva.
