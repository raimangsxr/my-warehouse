# Spec Delta

## ADDED Requirements

### Requirement: Rechazar merge en la API de resolución
La API de resolución de conflictos SHALL rechazar `merge` con HTTP 422 y conservar el conflicto y la entidad sin cambios.

#### Scenario: Consumidor envía merge no soportado
- **WHEN** un Administrador envía `resolution: "merge"` a `POST /api/sync/resolve` para un conflicto abierto
- **THEN** la API responde HTTP 422, el conflicto sigue abierto y no se incrementa la versión de la entidad ni se añade un cambio al registro de sincronización.
