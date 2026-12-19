# Spec Delta

## ADDED Requirements

### Requirement: Sugerencias de afinidad revisables
El sistema SHALL ofrecer a los Administradores, al pulsar «Organizar», agrupaciones de artículos normales activos del almacén calculadas con nombre, alias, descripción, etiquetas y un vocabulario curado de tareas, y SHALL mostrar las señales de cada propuesta sin atribuirles un historial real de uso.

#### Scenario: Artículos relacionados dispersos
- **GIVEN** pintura, cinta de enmascarar y brochas están en varias cajas normales del mismo almacén
- **WHEN** un Administrador pulsa «Organizar» en Cajas
- **THEN** ve una sugerencia con esos artículos, sus cajas actuales, la caja de destino propuesta, los motivos, la confianza y el número de traslados y cajas que abrir, junto a la opción «Dividir caja».

#### Scenario: Ubicación sin contenido común
- **WHEN** dos artículos solo comparten la ubicación física de su caja
- **THEN** no se sugiere agruparlos.

#### Scenario: Alcance del almacén
- **WHEN** un Administrador solicita sugerencias en su almacén
- **THEN** no aparecen artículos de otros almacenes, eliminados ni de medicamentos, ni cajas eliminadas o de medicamentos.

#### Scenario: Contribuidor
- **WHEN** un Contribuidor llama a la API de sugerencias
- **THEN** el servidor responde 403 sin revelar contenido.

### Requirement: Límites y confianza de las sugerencias
El sistema SHALL devolver como máximo 10 sugerencias, cada una con como máximo 30 artículos, ordenadas de forma estable, con confianza «Alta» o «Media»; las relaciones por debajo de «Media» SHALL descartarse.

#### Scenario: Muchas relaciones posibles
- **WHEN** el almacén admite más de 10 agrupaciones o una agrupación de más de 30 artículos
- **THEN** se muestran solo las 10 más relevantes, cada una con sus 30 artículos más relacionados.

#### Scenario: Resultado estable
- **WHEN** se piden sugerencias dos veces sin cambios en el inventario
- **THEN** se obtienen las mismas sugerencias en el mismo orden.

#### Scenario: Datos insuficientes
- **WHEN** no hay relaciones de confianza «Media» o superior
- **THEN** se muestra un estado vacío que explica que faltan nombres, etiquetas o descripciones comunes y ofrece «Dividir caja».

#### Scenario: Almacén grande
- **GIVEN** un almacén de referencia con 5.000 artículos activos en PostgreSQL
- **WHEN** un Administrador solicita sugerencias
- **THEN** el servidor responde en menos de 2 segundos.

### Requirement: Destino propuesto de bajo esfuerzo
El sistema SHALL proponer como destino una caja normal activa existente que ya contenga artículos de la agrupación, priorizando la que requiera menos traslados y menos cajas de origen, y nunca «Entrada de mercancías».

#### Scenario: Consolidar en la caja que más contiene
- **GIVEN** tres de cinco artículos relacionados ya están en la misma caja
- **WHEN** se calcula la sugerencia
- **THEN** esa caja es el destino propuesto y se estiman dos traslados.

#### Scenario: Artículos en la Entrada de mercancías
- **WHEN** la mayoría de los artículos relacionados están en «Entrada de mercancías»
- **THEN** el destino propuesto es otra caja normal y los artículos de la entrada figuran como traslados.

### Requirement: Aceptar una sugerencia como plan
El sistema SHALL permitir excluir artículos y cambiar el destino de una sugerencia antes de aceptarla, y al aceptarla SHALL crear el plan de reorganización del almacén con un paso pendiente por artículo a trasladar, sin mover ninguno.

#### Scenario: Ajustar y aceptar
- **WHEN** un Administrador excluye un artículo, elige otro destino válido y acepta
- **THEN** se crea el plan con los traslados restantes hacia ese destino y se abre su guía.

#### Scenario: Descartar
- **WHEN** un Administrador sale de las sugerencias sin aceptar
- **THEN** no se crea plan y ningún artículo cambia de caja.

#### Scenario: Plan ya activo
- **GIVEN** un plan de reorganización activo en el almacén
- **WHEN** un Administrador pulsa «Organizar»
- **THEN** se le ofrece continuar o cancelar el plan activo y no se pueden aceptar sugerencias hasta cerrarlo o cancelarlo.

#### Scenario: Inventario cambiado al aceptar
- **WHEN** un artículo de la sugerencia se movió o eliminó antes de aceptarla
- **THEN** el sistema rechaza la aceptación, recalcula la sugerencia y la muestra actualizada.

### Requirement: Sugerencias en escritorio y móvil
El sistema SHALL permitir consultar, ajustar y aceptar sugerencias en escritorio, móvil y móvil compacto con acciones etiquetadas utilizables con ratón, teclado y tacto.

#### Scenario: Escritorio
- **WHEN** un Administrador usa una pantalla de 1440×900
- **THEN** ve la lista de sugerencias y el detalle de la seleccionada a la vez y acepta con ratón o teclado.

#### Scenario: Móvil
- **WHEN** un Administrador usa una pantalla de 390×844 o 320×640
- **THEN** recorre las sugerencias en una columna, abre una, ve motivos y destino, excluye un artículo y acepta sin controles tapados, recortes ni desplazamiento horizontal involuntario.

#### Scenario: Estados
- **WHEN** las sugerencias cargan, no hay ninguna o la petición falla
- **THEN** se muestra un estado comprensible con la acción de reintentar, dividir una caja o volver a Cajas.
