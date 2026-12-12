# Proposal

## Why

AUD-007: el workflow de release ejecuta `alembic current || true`, por lo que un error de migraciones nunca bloquea la publicación de imágenes.

## What Changes

- Comprobar la cadena de revisiones Alembic y aplicar las migraciones a PostgreSQL efímero antes de publicar imágenes.
- Hacer fallar el workflow ante error, sin acceder a bases reales.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `runtime-and-release`: gate verificable de migraciones para releases.

## Impact

`.github/workflows/release-images.yml` y, si conviene, test o script local de verificación. No modifica despliegues ni manifiestos Kubernetes.

## Out of Scope

No se ejecuta una migración sobre producción ni se cambia el proceso de deploy.
