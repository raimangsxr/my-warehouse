# Spec Delta

## ADDED Requirements

### Requirement: Migraciones verificadas antes de publicar imágenes
El pipeline de release SHALL comprobar que la cadena Alembic es coherente y que las migraciones pueden aplicarse a una base PostgreSQL efímera antes de publicar imágenes.

#### Scenario: Migraciones válidas
- **WHEN** la cadena de revisiones es coherente y el upgrade termina correctamente en PostgreSQL de prueba
- **THEN** el workflow puede continuar a publicar imágenes.

#### Scenario: Migración rota
- **WHEN** la cadena tiene error o el upgrade falla en PostgreSQL de prueba
- **THEN** el workflow falla antes de publicar cualquiera de las imágenes.
