# admin-settings-and-activity Specification

## Purpose

Establece los permisos para las operaciones administrativas de cada warehouse, la consulta de actividad y papelera, y los flujos de configuracion y envio de correo.

## Requirements

### Requirement: Operaciones administrativas protegidas
El sistema SHALL reservar a Administradores la configuracion de un warehouse, exportacion/importacion, conflictos e invitar o gestionar miembros.

#### Scenario: Contribuidor solicita importacion de warehouse
- **WHEN** un Contribuidor intenta importar datos mediante la API de administracion
- **THEN** el backend deniega la operacion sobre ese warehouse.

### Requirement: Actividad y papelera accesibles a miembros
El sistema SHALL permitir que los miembros consulten la actividad y la papelera del warehouse al que pertenecen.

#### Scenario: Contribuidor consulta actividad
- **WHEN** un Contribuidor autenticado abre la actividad de su warehouse
- **THEN** puede consultar los eventos permitidos por su membresia.

### Requirement: Configuracion SMTP por warehouse
El sistema SHALL admitir configuracion SMTP independiente por warehouse con los modos de seguridad `starttls`, `ssl` y `none`.

#### Scenario: Administrador configura SMTP
- **WHEN** un Administrador guarda la configuracion SMTP de su warehouse
- **THEN** el sistema aplica esa configuracion para los envios correspondientes a dicho warehouse.

### Requirement: Prueba SMTP de entrega real
El sistema SHALL considerar satisfactoria una prueba SMTP solo cuando el servidor acepta realmente el mensaje de prueba, sin filtrar secretos en los errores.

#### Scenario: Servidor SMTP rechaza el mensaje
- **WHEN** el servidor SMTP falla o rechaza el mensaje de prueba
- **THEN** la API comunica una categoria de error sin exponer credenciales y no indica exito.

### Requirement: Invitacion conservada ante error de entrega
El sistema SHALL mantener el enlace de invitacion utilizable aunque falle su envio SMTP, sin prometer reintentos automaticos.

#### Scenario: Error de entrega de invitacion
- **WHEN** falla el envio del email de invitacion
- **THEN** se conserva la invitacion con enlace manual y se comunica el estado `failed`.

### Requirement: Exportacion e importacion controladas
El sistema SHALL ofrecer exportacion e importacion JSON del warehouse exclusivamente a Administradores.

#### Scenario: Administrador usa importacion
- **WHEN** un Administrador solicita importar JSON para su warehouse
- **THEN** se permite el flujo documentado sujeto a validacion y autorizacion del backend.

### Requirement: Actividad legible
La actividad del almacén SHALL mostrarse como frases en español que nombran a la persona, la acción y el elemento afectado, agrupadas por día, sin códigos de evento ni identificadores internos.

#### Scenario: Ajuste de stock
- **WHEN** un miembro consulta la actividad tras un ajuste de stock
- **THEN** ve una frase como «Ana sumó 1 unidad a Taladro percutor (ahora 2)», con la hora y un enlace al artículo.

#### Scenario: Elemento borrado despues del evento
- **GIVEN** un evento sobre un artículo que después se envió a la papelera
- **WHEN** se muestra la actividad
- **THEN** la frase conserva el nombre del artículo.

#### Scenario: Emails reservados a administradores
- **GIVEN** un miembro sin nombre visible o un evento sobre una invitación
- **WHEN** un Contribuidor consulta la actividad
- **THEN** las etiquetas no muestran ningún email (la frase dice «Alguien» o nombra el elemento de forma genérica), mientras que un Administrador sí ve el email como etiqueta.

#### Scenario: Agrupacion por dia
- **WHEN** la actividad incluye eventos de hoy, de ayer y de fechas anteriores
- **THEN** aparecen bajo los encabezados «Hoy», «Ayer» y la fecha en formato `es-ES`.

### Requirement: Filtros y paginacion de la actividad
La actividad SHALL poderse filtrar por tipo de evento, por persona y por elemento, y cargar eventos anteriores por páginas, aplicando los filtros en el servidor.

#### Scenario: Filtrar por persona y tipo
- **WHEN** un miembro elige la persona «Luis» y el tipo «Stock»
- **THEN** solo ve ajustes de stock hechos por Luis.

#### Scenario: Cargar actividad anterior
- **WHEN** el miembro pulsa «Cargar actividad anterior»
- **THEN** se añaden los eventos anteriores al último mostrado, sin duplicados ni huecos, con los mismos filtros.

#### Scenario: Cliente sin filtros
- **WHEN** un cliente solicita la actividad sin los nuevos parámetros
- **THEN** recibe los mismos eventos y campos que antes, más el nombre de la persona y la etiqueta del elemento.

### Requirement: Papelera con origen y restauracion multiple
La papelera SHALL separar artículos y cajas, mostrar la caja de origen y cuándo se borró cada elemento, y permitir restaurar uno o varios a la vez con opción de deshacer.

#### Scenario: Restaurar varios articulos
- **WHEN** un miembro selecciona varios artículos de la papelera y pulsa «Restaurar seleccionados»
- **THEN** vuelven a su caja de origen y un aviso ofrece «Deshacer», que los envía de nuevo a la papelera.

#### Scenario: Caja con padre borrado
- **WHEN** falla la restauración de una caja porque su caja padre está en la papelera
- **THEN** la interfaz explica que primero hay que restaurar la caja padre.

### Requirement: Eliminación permanente de artículos en papelera
El sistema SHALL permitir únicamente a los Administradores eliminar definitivamente uno o varios artículos de la papelera de su warehouse, con confirmación previa y sin opción de deshacer.

#### Scenario: Administrador elimina un artículo
- **GIVEN** un artículo pertenece al warehouse del Administrador y ya está en la papelera
- **WHEN** el Administrador confirma «Eliminar permanentemente» para ese artículo
- **THEN** el artículo desaparece de la papelera y ya no puede restaurarse, y el sistema mantiene la integridad de sus datos relacionados y de la sincronización.

#### Scenario: Administrador elimina varios artículos
- **GIVEN** varios artículos de la papelera están seleccionados
- **WHEN** el Administrador confirma la eliminación permanente de la selección
- **THEN** el sistema informa del resultado de cada operación y conserva seleccionados los artículos cuya eliminación haya fallado.

#### Scenario: Contribuidor consulta la papelera
- **WHEN** un Contribuidor abre la papelera
- **THEN** puede consultar y restaurar artículos conforme a los permisos existentes, pero no ve la acción de eliminación permanente.

#### Scenario: Contribuidor intenta eliminar mediante la API
- **WHEN** un Contribuidor solicita eliminar permanentemente un artículo mediante la API
- **THEN** el backend deniega la operación y el artículo permanece intacto.

#### Scenario: Artículo activo o de otro almacén
- **WHEN** un Administrador solicita eliminar permanentemente un artículo activo o ajeno a su warehouse
- **THEN** el backend rechaza la operación sin alterar ese artículo ni sus datos relacionados.

#### Scenario: Reenvío offline después de una purga
- **GIVEN** un cliente conserva comandos offline para un artículo que ya fue eliminado definitivamente
- **WHEN** sincroniza esos comandos o recibe el cambio de purga
- **THEN** el servidor no recrea ni modifica el artículo, confirma como rechazados los comandos atrasados, publica la purga con el cursor normal y el cliente elimina sus comandos y conflictos pendientes para ese artículo.

#### Scenario: Limpiar una foto privada local
- **GIVEN** un artículo en papelera tiene una foto local sin referencias compartidas
- **WHEN** un Administrador lo elimina definitivamente
- **THEN** la foto se retira del almacenamiento y su URL privada devuelve 404, mientras las fotos externas o referenciadas por otro artículo o borrador se conservan.

#### Scenario: Recuperar una limpieza de foto interrumpida
- **GIVEN** una foto se movió a cuarentena durante una purga que todavía no confirmó la transacción
- **WHEN** el backend recupera una limpieza interrumpida
- **THEN** restaura la foto si no existe lápida y la elimina de cuarentena si la lápida confirma la purga.

#### Scenario: Cancelar confirmación
- **WHEN** el Administrador cancela la confirmación de eliminación permanente
- **THEN** no se envía la solicitud de borrado y los artículos permanecen en la papelera.

#### Scenario: Cajas fuera del borrado permanente
- **WHEN** una persona consulta la pestaña de cajas de la papelera
- **THEN** no dispone de una acción de eliminación permanente de cajas.

### Requirement: Configuracion por secciones con estado
La configuración del almacén SHALL organizarse en las secciones Correo, IA, Avisos de medicamentos, Sincronización y Copias, cada una con un indicador de si está configurada o requiere atención, sin mostrar de nuevo los secretos guardados.

#### Scenario: IA sin clave
- **GIVEN** un almacén sin clave de IA guardada
- **WHEN** un Administrador abre Configuración
- **THEN** la sección IA muestra el estado «Falta la clave» y las demás secciones su propio estado.

#### Scenario: Secreto guardado
- **WHEN** un Administrador vuelve a abrir una sección con contraseña SMTP o clave de IA guardadas
- **THEN** ve que existen, enmascaradas, y puede reemplazarlas sin poder leerlas.

#### Scenario: Avisos sin correo configurado
- **GIVEN** un almacén sin SMTP configurado
- **WHEN** un Administrador consulta Avisos de medicamentos
- **THEN** la sección indica que los correos requieren configurar SMTP y muestra el horario guardado o inicial.

### Requirement: Configuración de avisos reservada al Administrador
El sistema SHALL permitir solo a Administradores consultar y modificar el horario mensual de avisos de su almacén; los cambios SHALL afectar únicamente a ese almacén.

#### Scenario: Administrador modifica horario
- **WHEN** un Administrador guarda un día y hora válidos para su almacén
- **THEN** la configuración queda aplicada a sus próximos avisos y se registra quién la cambió.

#### Scenario: Contribuidor u otro almacén
- **WHEN** un Contribuidor o un usuario ajeno intenta consultar o cambiar esa configuración
- **THEN** el backend deniega el acceso sin revelar ni alterar el horario.

### Requirement: Importacion confirmada antes de aplicarse
La importación de un almacén SHALL pedir confirmación, nombrando el archivo elegido y advirtiendo de que modificará los datos del almacén, antes de enviarlo.

#### Scenario: Cancelar importacion
- **WHEN** un Administrador elige un archivo de importación y cancela la confirmación
- **THEN** no se envía el archivo ni cambia ningún dato.

#### Scenario: Confirmar importacion
- **WHEN** el Administrador confirma la importación
- **THEN** se aplica el flujo existente y se muestran los recuentos de cajas, artículos y movimientos importados.

### Requirement: Registro de ediciones y movimientos de articulos
El sistema SHALL registrar en la actividad, en la misma transacción que el cambio, la edición de los datos de un artículo, su cambio de caja con las cajas de origen y destino, y el stock resultante de cada ajuste.

#### Scenario: Mover un articulo de caja
- **WHEN** un miembro cambia la caja de un artículo
- **THEN** la actividad registra el movimiento con los nombres de la caja de origen y de destino.

#### Scenario: Editar un articulo
- **WHEN** un miembro modifica el nombre, la descripción, las etiquetas u otros datos de un artículo
- **THEN** la actividad registra la edición indicando qué datos cambiaron, sin copiar sus valores privados.

#### Scenario: Stock resultante
- **WHEN** se ajusta el stock de un artículo
- **THEN** el evento incluye la cantidad resultante tras el ajuste.

#### Scenario: Evento anterior sin stock resultante
- **GIVEN** un ajuste registrado antes de este cambio
- **WHEN** se muestra en la actividad
- **THEN** la frase indica la cantidad sumada o restada sin inventar el stock resultante.

### Requirement: Actividad de traslado entre almacenes
El sistema SHALL registrar el traslado en ambos almacenes en la misma transacción que lo confirma, conservando en el origen solo un evento mínimo.

#### Scenario: Evento en origen
- **WHEN** termina un traslado
- **THEN** la actividad del origen muestra «Caja «Nombre» trasladada a otro almacén» con la persona y la fecha, sin enlace a la caja ni a sus artículos, y deja de mostrar los eventos de los elementos trasladados.

#### Scenario: Evento en destino
- **WHEN** termina un traslado
- **THEN** la actividad del destino muestra «Caja «Nombre» recibida desde otro almacén» con los recuentos trasladados, junto al historial anterior de esos elementos.

#### Scenario: Exportación posterior
- **WHEN** un Administrador exporta cualquiera de los dos almacenes tras el traslado
- **THEN** la exportación del destino incluye los elementos trasladados y su historial, y la del origen no los incluye.
