# cross-warehouse-box-transfer Specification

## Purpose

Define el traslado definitivo de una caja y todo su contenido entre almacenes independientes, con permisos, progreso, datos y acceso coherentes en ambos lados.

## Requirements

### Requirement: Traslado autorizado y revisable
El sistema SHALL permitir trasladar una caja a otro almacén solo a una persona que sea Administradora en origen y destino, mediante una revisión y una confirmación explícitas.

#### Scenario: Recorrido en escritorio y móvil
- **WHEN** una Administradora abre el detalle de una caja en escritorio o móvil, incluidos 390 y 320 píxeles
- **THEN** encuentra «Mover a otro almacén», elige un destino entre los almacenes donde es Administradora, revisa el alcance y confirma desde controles visibles y utilizables con ratón, teclado o tacto.

#### Scenario: Contenido de la revisión
- **WHEN** la Administradora revisa el traslado
- **THEN** ve el destino, el número de cajas, artículos, artículos en papelera y fotos, que la caja llegará al nivel superior del destino, y cualquier aviso o bloqueo.

#### Scenario: Nombres repetidos
- **WHEN** existen cajas con el mismo nombre en el nivel superior del destino
- **THEN** la revisión muestra un aviso y permite confirmar el traslado sin renombrarlas.

#### Scenario: Lotes que se eliminarán
- **WHEN** hay lotes de intake dirigidos a cajas del subárbol
- **THEN** la revisión indica cuántos lotes se eliminarán y cuántos borradores sin guardar contienen; los lotes y borradores se eliminan únicamente en el commit exitoso del traslado.

#### Scenario: Intake en procesamiento
- **WHEN** un lote dirigido al subárbol está procesando borradores
- **THEN** la revisión bloquea el traslado hasta que termine el procesamiento, para conservar los borradores y sus resultados.

#### Scenario: Plan de reorganización activo
- **WHEN** el almacén de origen tiene un plan de reorganización activo cuyo origen, destino o pasos afectan al subárbol
- **THEN** el traslado se bloquea con una explicación y un acceso al plan para terminarlo o cancelarlo antes de reintentar.

#### Scenario: Permiso insuficiente
- **WHEN** una persona sin rol Administrador en cualquiera de los dos almacenes intenta trasladar por interfaz o API
- **THEN** no ve la acción y la API deniega la operación sin revelar datos privados ni modificar ningún almacén.

#### Scenario: Entrada protegida
- **WHEN** se intenta trasladar la caja de entrada protegida
- **THEN** el sistema rechaza la operación sin cambios.

### Requirement: Traslado en segundo plano con progreso visible
El sistema SHALL ejecutar el traslado en segundo plano, sin límite de tamaño, y SHALL mostrar su progreso en la caja en el almacén de origen y en el de destino hasta que termine.

#### Scenario: Progreso en origen
- **WHEN** un miembro del almacén de origen abre Cajas o el detalle de la caja durante el traslado, en escritorio o móvil
- **THEN** ve «Trasladándose a otro almacén» con el porcentaje o la fase «Finalizando», sin que se le revele el destino si no es miembro de él, y las acciones de edición del subárbol aparecen deshabilitadas.

#### Scenario: Progreso en destino
- **WHEN** un miembro del almacén de destino abre Cajas durante el traslado
- **THEN** ve en el nivel superior una entrada «Recibiendo «Nombre»» con el porcentaje o la fase «Finalizando», que no se puede abrir hasta completarse.

#### Scenario: Salir de la pantalla
- **WHEN** la Administradora cierra la revisión, navega a otra pantalla o cierra la aplicación tras confirmar
- **THEN** el traslado continúa y el progreso se muestra al volver.

#### Scenario: Solo lectura durante el traslado
- **WHEN** alguien intenta modificar cajas, artículos, stock, favoritos o lotes del subárbol durante el traslado, también mediante sincronización offline
- **THEN** el servidor rechaza el cambio indicando que la caja está en traslado y la interfaz muestra las acciones como no disponibles en escritorio y móvil.

#### Scenario: Escritura concurrente con la confirmación
- **WHEN** una escritura del subárbol coincide con la confirmación del traslado
- **THEN** se serializa con el bloqueo del traslado: termina antes de establecerlo o se rechaza sin modificar datos; el traslado revalida la revisión después de cualquier escritura anterior.

#### Scenario: Fin del traslado
- **WHEN** el traslado termina con éxito
- **THEN** la caja desaparece del origen, la entrada provisional del destino se convierte en la caja navegable y quien lo inició ve un aviso de traslado completado.

### Requirement: Contenido íntegro y exclusivo en destino
El sistema SHALL trasladar la caja seleccionada, todas sus cajas descendientes y sus artículos, incluidos los que están en papelera, con fotos, metadatos, stock, datos de medicamento e historial, de forma que pertenezcan exclusivamente al destino tras el éxito.

#### Scenario: Traslado completo
- **WHEN** termina el traslado de una caja con subcajas y artículos
- **THEN** toda la jerarquía aparece en el nivel superior del destino con sus datos, stock y cajas físicas, sus fotos se cargan allí y dejan de aparecer o ser accesibles en origen, incluso mediante URLs antiguas.

#### Scenario: Recolocar en destino
- **WHEN** una persona con permiso mueve después la caja trasladada bajo otra caja del destino
- **THEN** se aplica el movimiento de cajas existente con sus reglas de tipo y jerarquía.

#### Scenario: Historial trasladado
- **WHEN** un miembro del destino consulta la actividad o los movimientos de un artículo trasladado
- **THEN** ve su historial anterior al traslado y un evento de recepción desde otro almacén.

#### Scenario: Papelera trasladada
- **WHEN** el subárbol tenía artículos en papelera
- **THEN** aparecen en la papelera del destino y desaparecen de la del origen.

#### Scenario: Favoritos
- **WHEN** había usuarios con artículos del subárbol marcados como favoritos
- **THEN** los conservan quienes son miembros del destino y se eliminan para quienes no lo son.

### Requirement: Traslado consistente y recuperable
El sistema SHALL evitar traslados parciales, duplicados y pérdidas de datos ante errores, reintentos, caídas o cambios concurrentes.

#### Scenario: Error de media o persistencia
- **WHEN** falla la preparación de una foto o la escritura de datos
- **THEN** no se confirma un traslado parcial, la caja y sus lotes quedan íntegros en origen, se eliminan las copias temporales, se libera el solo lectura, el progreso muestra el error y una Administradora puede iniciar una revisión nueva para reintentar o descartar el traslado.

#### Scenario: Fallo de limpieza tras el commit
- **WHEN** falla la retirada de los bytes antiguos después del commit
- **THEN** el traslado permanece completado, las URLs antiguas no sirven esos bytes y la limpieza se puede reintentar sin revertir datos.

#### Scenario: Reintento de confirmación
- **WHEN** se repite la misma confirmación después de una respuesta perdida
- **THEN** el sistema devuelve el mismo traslado sin duplicar cajas, movimientos ni fotos.

#### Scenario: Reinicio del servidor
- **WHEN** el servidor se reinicia durante un traslado en curso
- **THEN** el traslado se reanuda o termina en error recuperable sin dejar datos a medias.

#### Scenario: Cambio concurrente
- **WHEN** cambian el subárbol, sus artículos o los permisos entre la revisión y la confirmación, o antes del paso final
- **THEN** no se aplica una revisión obsoleta y se pide revisar de nuevo.

#### Scenario: Revocación de rol durante la preparación
- **WHEN** la persona solicitante deja de ser Administradora en el origen o destino mientras se prepara el traslado
- **THEN** el traslado falla sin mover datos, conserva íntegro el subárbol en origen y libera su solo lectura.

#### Scenario: Borrado de un almacén durante el traslado
- **WHEN** alguien intenta borrar el almacén de origen o destino mientras hay un traslado activo
- **THEN** la API rechaza el borrado sin cambios hasta que el traslado termine o falle.

#### Scenario: Cola offline de este dispositivo
- **WHEN** el dispositivo de la Administradora tiene comandos offline pendientes que afectan al subárbol
- **THEN** la revisión bloquea la confirmación y ofrece sincronizar antes de reintentar.

#### Scenario: Sin conexión
- **WHEN** la persona intenta revisar o confirmar el traslado sin conexión
- **THEN** se informa que requiere conexión y no se encola la operación.
