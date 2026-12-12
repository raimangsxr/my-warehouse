# Spec Delta

## ADDED Requirements

### Requirement: Pull incremental sin omisiones
La API SHALL permitir recuperar todos los cambios posteriores a `since_seq` mediante páginas finitas y SHALL devolver un cursor que nunca avance más allá del último cambio entregado.

#### Scenario: Más de una página
- **GIVEN** 501 cambios posteriores al cursor del cliente
- **WHEN** el cliente solicita cambios y sigue las páginas indicadas
- **THEN** recibe los 501 cambios una sola vez, en orden, sin saltarse el último.

#### Scenario: Interrupción entre páginas
- **GIVEN** una primera página confirmada y otra pendiente
- **WHEN** la conexión falla antes de guardar la segunda página
- **THEN** el siguiente pull reanuda desde el último cursor confirmado sin omitir cambios.

#### Scenario: Compatibilidad de cursor
- **WHEN** un consumidor existente usa `since_seq` y `last_seq`
- **THEN** esos campos mantienen su significado incremental y el nuevo indicador `has_more` informa si quedan páginas.

#### Scenario: Confirmaciones concurrentes fuera de orden
- **GIVEN** dos transacciones que generan eventos de sync en PostgreSQL, la primera con una secuencia menor aún sin confirmar
- **WHEN** la segunda confirma y un pull intenta avanzar el cursor
- **THEN** el pull espera el commit o rollback de la primera y no avanza más allá de un evento confirmado que no haya entregado.

#### Scenario: Escritores concurrentes sin bloqueo circular de sync
- **GIVEN** una transferencia y otra operación que modifican filas compartidas en distinto orden
- **WHEN** ambas generan eventos de sync
- **THEN** el mecanismo de paginación no añade un lock de productor que pueda cerrar un ciclo de espera entre esas filas.
