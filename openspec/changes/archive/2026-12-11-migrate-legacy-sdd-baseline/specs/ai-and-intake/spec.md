## Purpose

Define los borradores creados a partir de fotografias, el enriquecimiento de articulos asistido por IA y la revision y confirmacion de lotes de entrada.

## ADDED Requirements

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
- **THEN** puede seguir los estados Nuevo, Procesado, Error y Guardado, y confirmar los drafts validos.

#### Scenario: Fallo de IA en intake
- **WHEN** falla la generacion de un draft del lote sin una alternativa IA valida
- **THEN** el draft queda en estado de error y no se sustituye por un resultado heuristico no-IA.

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
