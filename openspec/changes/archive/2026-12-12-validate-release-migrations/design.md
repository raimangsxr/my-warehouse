# Design

## Context

Ver proposal.md. El release instala dependencias y ejecuta pytest antes de publicar, pero su paso Alembic termina siempre en éxito por `|| true`. El backend desplegado usa PostgreSQL y un job de migración separado.

## Goals / Non-Goals

**Goals:** fallo temprano ante revisiones o upgrades inválidos, sin tocar datos externos.

**Non-Goals:** desplegar, modificar Kubernetes o garantizar compatibilidad de datos reales no representados por una base nueva.

## Decisions

1. Separar un job de validación con PostgreSQL efímero del job de publicación. Ejecutar comprobación de revisiones más `alembic upgrade head` contra esa base; el job de publicación depende de la validación y solo se ejecuta en eventos de release. Activar la validación también en PR hacia `main` permite probar el fallo sin publicar imágenes. Alternativa: `alembic current` sobre base inexistente; no verifica upgrade y hoy se ignora su error.
2. No usar secretos de producción para la base de prueba. Configurar credenciales efímeras del workflow. Alternativa: apuntar a un entorno compartido; aumenta riesgo operativo y queda fuera de autorización.

## Risks / Trade-offs

- [Upgrade en base vacía no detecta problemas con datos legados] → mantener pruebas de migración de backfill existentes y tratar compatibilidad con datos reales como verificación separada previa a despliegue.
