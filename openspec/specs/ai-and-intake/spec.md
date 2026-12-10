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
