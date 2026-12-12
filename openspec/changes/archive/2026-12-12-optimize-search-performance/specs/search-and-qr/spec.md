# Spec Delta

## ADDED Requirements

### Requirement: Rendimiento medible de la búsqueda de artículos
El sistema SHALL reducir la latencia de búsqueda en almacenes medianos sin cambiar los artículos devueltos, su orden de relevancia ni los filtros existentes.

#### Scenario: Mejora de latencia en un almacén con 10.000 artículos
- **GIVEN** una base PostgreSQL con 10.000 artículos activos y un p95 de referencia capturado en el mismo entorno antes del cambio
- **WHEN** se ejecuta el mismo conjunto reproducible de búsquedas selectivas de tres o más caracteres, incluidos título, descripción, alias, tag, ubicación y ruta de caja
- **THEN** el p95 del endpoint es al menos un 30 % menor que la referencia y cada consulta devuelve los mismos IDs en el mismo orden
