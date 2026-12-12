# Revisión final

- La transacción del ajuste confirma movimiento, changelog y actividad en un único commit; las excepciones provocan rollback.
- La colisión de `command_id` se reconoce solo cuando el constraint único del movimiento falla y el comando existe tras el rollback.
- La prueba de concurrencia y la suite de sincronización pasaron en PostgreSQL 18 local. La prueba usa funciones y sintaxis disponibles en PostgreSQL 16.
- **Pendiente para el PR:** ejecutar la suite backend con `TEST_POSTGRES_URL` apuntando a PostgreSQL 16 (servicio configurado en `.github/workflows/pr-quality-gates.yml`). PostgreSQL 16 no está disponible localmente; Docker no está activo.
