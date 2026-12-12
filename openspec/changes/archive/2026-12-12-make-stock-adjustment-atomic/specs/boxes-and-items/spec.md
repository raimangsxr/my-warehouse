# Spec Delta

## ADDED Requirements

### Requirement: Ajuste de stock atómico y auditable
El sistema SHALL confirmar conjuntamente el movimiento de stock, el evento de actividad y el cambio de sincronización de un ajuste, y SHALL aplicar un `command_id` de ajuste como máximo una vez.

#### Scenario: Ajuste confirmado
- **WHEN** un miembro ajusta stock con un `command_id` nuevo
- **THEN** se guarda exactamente un movimiento, un cambio de sincronización y un evento de actividad correspondientes.

#### Scenario: Fallo al registrar auditoría
- **WHEN** falla la persistencia del cambio de sincronización o del evento de actividad
- **THEN** el movimiento de stock tampoco queda confirmado.

#### Scenario: Reintento del mismo comando
- **WHEN** se reenvía un ajuste ya confirmado con el mismo `command_id`
- **THEN** el stock no cambia de nuevo ni se duplican sus registros.
