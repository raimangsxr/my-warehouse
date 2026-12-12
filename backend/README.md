# my-warehouse backend

## Run locally

```bash
cd backend
uv sync
uv run uvicorn app.main:app --reload
```

## Migrations

```bash
cd backend
uv run alembic upgrade head
```

El workflow de release comprueba el historial Alembic y ejecuta `upgrade head` y
`current --check-heads` en una base PostgreSQL 16 efímera. Esta validación también
corre en PR; la publicación solo se ejecuta en releases y depende de su resultado.
Esto verifica la cadena y la instalación desde una base vacía. No prueba la
compatibilidad con datos legados de una base real; las pruebas de migración de
backfill y la verificación previa al despliegue cubren ese caso por separado.

## Tests

```bash
cd backend
uv run pytest
```

## Resolución de conflictos de sincronización

`POST /api/sync/resolve` admite `keep_server` y `keep_client`. Las versiones anteriores del API también aceptaban `merge`, pero ese valor no ofrecía una semántica de combinación definida y ahora se rechaza con HTTP 422 antes de cambiar el conflicto o la entidad.

Los clientes que envíen `merge` deben actualizarse para elegir una de las dos resoluciones admitidas. No se requiere migración de datos.
