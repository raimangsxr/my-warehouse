# Benchmark de sugerencias

El script `backend/scripts/benchmark_reorganization_suggestions.py` crea tablas temporales en PostgreSQL, carga 5.000 artículos de fixture, vuelve a leerlos y mide la generación de sugerencias. Las tablas desaparecen al cerrar la conexión.

Comando ejecutado desde `backend` con Python 3.13 y PostgreSQL 16 en un contenedor local efímero:

```bash
TEST_POSTGRES_URL=postgresql+psycopg://postgres:postgres@127.0.0.1:<puerto>/warehouse_test \
  .venv/bin/python -m scripts.benchmark_reorganization_suggestions --runs 20 --warmups 3
```

Resultado de 20 mediciones después de 3 calentamientos:

| Artículos | Mediana | p95 | Máximo | Objetivo |
| ---: | ---: | ---: | ---: | ---: |
| 5.000 | 0,098 s | 0,115 s | 0,116 s | p95 < 2 s: cumplido |

El tiempo incluye la lectura de las 5.000 filas de PostgreSQL y el cálculo de las sugerencias en Python. El resultado caracteriza el equipo local; no sustituye una medición en CI o en el hardware de producción.
