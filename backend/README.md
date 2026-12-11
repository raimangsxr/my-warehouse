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

## Tests

```bash
cd backend
uv run pytest
```

## Resolución de conflictos de sincronización

`POST /api/sync/resolve` admite `keep_server` y `keep_client`. Las versiones anteriores del API también aceptaban `merge`, pero ese valor no ofrecía una semántica de combinación definida y ahora se rechaza con HTTP 422 antes de cambiar el conflicto o la entidad.

Los clientes que envíen `merge` deben actualizarse para elegir una de las dos resoluciones admitidas. No se requiere migración de datos.
