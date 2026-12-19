# box-content-organization Specification

## Purpose

Permite a los Administradores de un almacén reorganizar físicamente su contenido mediante un plan compartido, revisable y reanudable, con traslados agrupados que solo se registran tras confirmar que se hicieron.

## Requirements

### Requirement: Plan de reorganización único y de Administradores
El sistema SHALL mantener como máximo un plan de reorganización activo por almacén, compartido por sus Administradores. Solo un Administrador con membresía vigente SHALL poder crearlo, editarlo, confirmar o deshacer traslados, cancelarlo y cerrarlo; cualquier Administrador SHALL poder continuar el plan iniciado por otro.

#### Scenario: Contribuidor sin acceso
- **GIVEN** un Contribuidor del almacén
- **WHEN** abre Cajas o el detalle de una caja, o llama a la API de planes
- **THEN** no ve Organizar, Dividir caja ni la tarjeta de plan en curso, y el servidor responde 403 sin revelar ni modificar el plan.

#### Scenario: Segundo plan
- **GIVEN** un plan activo en el almacén
- **WHEN** un Administrador intenta crear otro plan o dividir una caja
- **THEN** el sistema no crea nada y le ofrece continuar o cancelar el plan activo.

#### Scenario: Otro Administrador continúa
- **GIVEN** un plan iniciado por un Administrador con pasos pendientes
- **WHEN** otro Administrador del mismo almacén lo abre
- **THEN** ve el mismo progreso y puede confirmar los pasos pendientes.

#### Scenario: Pérdida de rol o membresía
- **WHEN** quien perdió el rol de Administrador o la membresía intenta consultar o confirmar un paso
- **THEN** el servidor deniega la operación y ningún artículo cambia de caja.

#### Scenario: Otro almacén
- **WHEN** un Administrador solicita un plan, grupo o paso de un almacén distinto del suyo
- **THEN** el servidor responde como recurso inexistente sin revelar su contenido.

### Requirement: Acceso y reanudación desde Cajas
El sistema SHALL ofrecer a los Administradores, en Cajas y en escritorio y móvil, la acción «Organizar» y, cuando exista un plan activo, una tarjeta «Organización en curso» con el progreso y las acciones «Continuar» y «Cancelar».

#### Scenario: Sin plan activo
- **WHEN** un Administrador abre Cajas sin plan activo
- **THEN** ve «Organizar», que le permite elegir la caja que quiere dividir.

#### Scenario: Reanudar tras salir
- **GIVEN** un plan con algunos grupos confirmados
- **WHEN** un Administrador recarga la aplicación o vuelve a Cajas desde otro dispositivo
- **THEN** la tarjeta muestra el progreso y «Continuar» abre el siguiente grupo pendiente sin repetir los ya confirmados.

### Requirement: División de caja
El sistema SHALL permitir a un Administrador, desde el detalle de una caja normal, crear una caja normal nueva hermana de la original y elegir cuáles de sus artículos directos se trasladarán a ella mediante un plan. Las subcajas y los artículos de subcajas SHALL quedar fuera de la selección.

#### Scenario: Dividir caja
- **WHEN** un Administrador elige «Dividir caja», da nombre y ubicación a la caja nueva y selecciona artículos directos
- **THEN** el sistema crea la caja nueva bajo el mismo padre que la original y un plan con esos traslados pendientes, sin mover todavía ningún artículo.

#### Scenario: Cancelar antes de crear
- **WHEN** el Administrador cancela el formulario de división antes de confirmarlo
- **THEN** no se crean caja ni plan y ningún artículo se mueve.

#### Scenario: Cancelar después de crear
- **GIVEN** una división confirmada con traslados pendientes
- **WHEN** un Administrador cancela el plan
- **THEN** la caja nueva permanece con los artículos ya confirmados, o vacía si no hubo ninguno, y puede gestionarse con las acciones habituales de cajas.

#### Scenario: Selección demasiado grande
- **WHEN** un Administrador selecciona más de 200 artículos para una división
- **THEN** el sistema impide confirmarla y le pide reducir la selección.

#### Scenario: Caja de medicamentos
- **WHEN** un Administrador abre el detalle de una caja de medicamentos
- **THEN** no se ofrece «Dividir caja».

#### Scenario: Entrada de mercancías
- **WHEN** un Administrador divide la caja «Entrada de mercancías»
- **THEN** la caja nueva es una caja normal sin la protección de caja de entrada.

### Requirement: Revisión de pasos pendientes
El sistema SHALL permitir a un Administrador excluir artículos y cambiar el destino de cualquier paso pendiente. Un destino válido SHALL ser una caja normal activa del mismo almacén, distinta de la caja actual del artículo y distinta de «Entrada de mercancías».

#### Scenario: Cambiar un destino
- **WHEN** un Administrador cambia el destino de un paso pendiente porque la caja no tiene espacio
- **THEN** el paso pasa al grupo del nuevo par origen → destino y el resumen y el orden se recalculan, sin afirmar conocer la capacidad física.

#### Scenario: Destino no válido
- **WHEN** el destino elegido es la caja actual, «Entrada de mercancías», una caja eliminada, de medicamentos o de otro almacén
- **THEN** el sistema rechaza el cambio y explica cómo corregirlo.

#### Scenario: Excluir un artículo
- **WHEN** un Administrador excluye un artículo pendiente
- **THEN** el artículo deja el plan y no cambia de caja.

### Requirement: Guía por grupos de traslado
El sistema SHALL agrupar los pasos pendientes por par de caja origen y destino, ordenar los grupos para reducir aperturas de cajas y mostrar en cada grupo las rutas y códigos cortos de ambas cajas y la lista de artículos con foto y nombre, todos marcados de inicio.

#### Scenario: Confirmar un grupo
- **WHEN** un Administrador traslada físicamente los artículos marcados y pulsa «Confirmar traslado»
- **THEN** el sistema mueve esos artículos al destino, marca sus pasos como realizados y muestra el siguiente grupo y el progreso total.

#### Scenario: Desmarcar artículos
- **WHEN** un Administrador desmarca artículos antes de confirmar el grupo
- **THEN** solo se mueven los marcados y los demás quedan pendientes en el mismo grupo.

#### Scenario: Reintento de confirmación
- **WHEN** se reenvía la confirmación de un grupo o paso ya aplicado
- **THEN** ningún artículo se mueve dos veces y el servidor devuelve el resultado ya registrado.

#### Scenario: Sin conexión
- **WHEN** falla la red al confirmar un grupo
- **THEN** el grupo se muestra «Por comprobar», no se marca como realizado ni se encola offline, y el cliente consulta su estado al servidor antes de permitir reintentar.

#### Scenario: Plan completado
- **WHEN** no quedan pasos pendientes
- **THEN** el Administrador ve un resumen de artículos trasladados, omitidos y excluidos y puede cerrar el plan.

### Requirement: Verificación opcional del destino por QR
El sistema SHALL permitir en cada grupo escanear el QR de la caja de destino o introducir su código corto para comprobar que es la caja correcta, sin hacer obligatorio el escaneo para confirmar.

#### Scenario: Destino correcto
- **WHEN** el Administrador escanea el QR de la caja de destino del grupo
- **THEN** el grupo muestra el destino como verificado.

#### Scenario: Caja equivocada
- **WHEN** el Administrador escanea otra caja
- **THEN** el sistema avisa de que no es el destino, indica la caja esperada y no confirma ningún traslado.

#### Scenario: Escáner no disponible
- **WHEN** el navegador no permite usar la cámara
- **THEN** el Administrador puede introducir el código corto o confirmar sin verificar.

### Requirement: Deshacer el último grupo confirmado
El sistema SHALL permitir, mientras el plan siga activo, deshacer el último grupo confirmado devolviendo a su caja de origen los artículos que sigan en el destino sin cambios posteriores.

#### Scenario: Deshacer
- **WHEN** un Administrador deshace el último grupo confirmado
- **THEN** sus artículos vuelven a la caja de origen, sus pasos vuelven a pendientes y se registran actividad y sincronización del movimiento inverso.

#### Scenario: Artículo cambiado después
- **GIVEN** un artículo del grupo se movió o editó después de confirmarlo
- **WHEN** un Administrador deshace el grupo
- **THEN** ese artículo no se devuelve, se muestra como conflicto y el resto del grupo sí se deshace.

#### Scenario: Plan cerrado o cancelado
- **WHEN** el plan ya no está activo
- **THEN** no se ofrece deshacer.

### Requirement: Conflictos con cambios concurrentes
El sistema SHALL detener un paso cuyo artículo, origen o destino haya cambiado desde que se planificó, mostrar el estado actual y ofrecer omitir el paso, elegir otro destino válido o aceptar la ubicación actual del artículo.

#### Scenario: Artículo movido por otra persona
- **GIVEN** un artículo pendiente fue movido, editado o enviado a la papelera fuera del plan
- **WHEN** se confirma su grupo
- **THEN** ese paso no se aplica y queda en conflicto, mientras los demás pasos válidos del grupo sí se aplican.

#### Scenario: Destino eliminado
- **WHEN** la caja de destino de un grupo se eliminó
- **THEN** sus pasos quedan en conflicto y el Administrador debe elegir otro destino u omitirlos.

#### Scenario: Resolver un conflicto
- **WHEN** el Administrador elige omitir, otro destino o aceptar la ubicación actual
- **THEN** el paso pasa a omitido, se reasigna como pendiente o se marca resuelto sin movimiento, respectivamente.

### Requirement: Integridad de los traslados guiados
El sistema SHALL guardar de forma atómica cada confirmación o deshacer, junto con su actividad y su registro de sincronización, sin modificar stock, cajas físicas de medicamentos ni artículos fuera del grupo.

#### Scenario: Confirmación válida
- **WHEN** se confirma un grupo autorizado
- **THEN** los movimientos, sus registros `item.moved`, la sincronización y el estado de los pasos se guardan en una sola transacción.

#### Scenario: Confirmaciones simultáneas
- **WHEN** dos Administradores confirman el mismo grupo a la vez
- **THEN** cada artículo se mueve una sola vez y ambos ven el mismo resultado final.

### Requirement: Recorrido en escritorio y móvil
El sistema SHALL permitir dividir una caja, revisar, confirmar grupos, verificar por QR, deshacer, resolver conflictos y reanudar en escritorio, móvil y móvil compacto, con acciones etiquetadas utilizables con ratón, teclado y tacto según el dispositivo.

#### Scenario: Escritorio
- **WHEN** un Administrador usa una pantalla de 1440×900
- **THEN** ve el grupo actual junto al resumen del plan y opera todas las acciones con ratón y teclado.

#### Scenario: Móvil
- **WHEN** un Administrador usa una pantalla de 390×844 o 320×640
- **THEN** llega desde Cajas en la navegación inferior, confirma un grupo, escanea el destino y ve el resultado sin controles tapados por la navegación, recortes ni desplazamiento horizontal involuntario.

#### Scenario: Estados de la guía
- **WHEN** el plan carga, no tiene pasos o la petición falla
- **THEN** se muestra un estado comprensible y una acción para reintentar o volver a Cajas.
