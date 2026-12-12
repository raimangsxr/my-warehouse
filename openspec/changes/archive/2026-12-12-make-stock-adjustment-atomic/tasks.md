# Tasks

## 1. Transacción de ajuste

- [x] 1.1 Unificar movimiento, changelog y actividad en una transacción; probar que los tres persisten en éxito y ninguno persiste cuando falla un registro posterior.
- [x] 1.2 Tratar colisión de `command_id` como reintento solo al confirmar el duplicado real y propagar otros errores de integridad; probar reintento y error ajeno.

## 2. Integración

- [x] 2.1 Ejecutar suite backend, Ruff y `openspec validate --all --strict`; verificar concurrencia de ajustes en PostgreSQL efímero si el entorno de prueba está disponible.
