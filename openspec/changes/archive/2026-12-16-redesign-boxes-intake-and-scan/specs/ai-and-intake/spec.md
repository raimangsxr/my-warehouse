# Spec Delta

## MODIFIED Requirements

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

## ADDED Requirements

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
