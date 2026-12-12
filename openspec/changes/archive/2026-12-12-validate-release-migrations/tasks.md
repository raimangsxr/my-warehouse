# Tasks

## 1. Gate de release

- [x] 1.1 Añadir PostgreSQL efímero y reemplazar `alembic current || true` por comprobación de revisiones y `upgrade head` obligatorio antes de publicar; verificar fallo ante migración rota y éxito ante cadena válida.
- [x] 1.2 Documentar el alcance de la verificación de base vacía y validar sintaxis del workflow y ejecución de migraciones en entorno de prueba.

## 2. Integración

- [x] 2.1 Ejecutar suite backend, Ruff y `openspec validate --all --strict`; comprobar en PR de prueba que no se publican imágenes cuando falla el gate, sin tocar despliegues.

### Evidencia de integración (2026-12-12)

- PR temporal [#16](https://github.com/raimangsxr/my-warehouse/pull/16), cerrado tras la prueba: una excepción deliberada en la revisión `20260820_0014` hizo fallar `alembic upgrade head` en PostgreSQL 16 con `RuntimeError: intentional CI migration failure`.
- [Run negativo de Release Images](https://github.com/raimangsxr/my-warehouse/actions/runs/48911395135): el job `Validate release` falló en el paso de migraciones y `Build and push release images` terminó `skipped`, sin ejecutar pasos. No se creó release ni tag; la rama temporal se eliminó.
- Rama definitiva, sin migración rota: 112 tests backend, 251 frontend, build de producción, Ruff, `actionlint`, `openspec validate --all --strict` (12/12) y `git diff --check` correctos. Las cuatro pruebas de migración incluyen base vacía, actualización desde una revisión anterior y fallos de historial y upgrade.
