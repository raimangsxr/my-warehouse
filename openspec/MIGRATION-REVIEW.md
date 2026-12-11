# Revisión de cierre de la migración a OpenSpec 2.3

## Alcance y fuentes

OpenSpec 2.3 con `schema: spec-driven` es la única metodología SDD vigente. Los dos contratos legacy (`app` y `ops-platform`) y los once expedientes `001`–`011` están en el backup; las rutas históricas son trazabilidad, no reglas activas. `specs/`, `AGENTS.md`, Spec Kit, Orca y reglas legacy se retiraron intencionadamente. No se crean once changes funcionales.

## Correspondencia revisada

| Expediente histórico | Capacidad OpenSpec |
|---|---|
| 001 | boxes-and-items, search-and-qr, offline-and-sync |
| 002 | warehouse-lifecycle |
| 003 | runtime-and-release |
| 004 | pwa-and-mobile-ux, runtime-and-release |
| 005 | runtime-and-release |
| 006 | admin-settings-and-activity, memberships-and-invitations |
| 007 | memberships-and-invitations, admin-settings-and-activity |
| 008 | identity-and-profile, warehouse-lifecycle, pwa-and-mobile-ux, boxes-and-items |
| 009 | ai-and-intake |
| 010 | ai-and-intake |
| 011 | memberships-and-invitations |

El contrato `app` cubre las nueve capacidades de aplicación; `ops-platform` cubre `runtime-and-release`. La matriz de verificación enumera 52 requisitos y 73 escenarios de las diez capacidades. La correspondencia es de procedencia, no equivalencia literal de cada detalle histórico. Las omisiones no críticas de pruebas directas quedan como backlog de 23 escenarios, sin crear requisitos nuevos. El comportamiento de sesiones tras cambiar o restablecer contraseña se registra como hallazgo pendiente en `RECONCILIATION-DECISIONS.md`.

## Evidencia y decisión de cierre

La matriz registra 50 escenarios validados y 23 pendientes de prueba directa. El PR #11 tiene cuatro quality gates correctos: backend, frontend, build y OpenSpec strict. `main` exige esos checks por ruleset y el paso por PR; la regla configura cero aprobaciones obligatorias, por lo que la revisión del propietario es una decisión humana explícita pendiente. Kubernetes está fuera de alcance y sus placeholders son un riesgo conocido. Codex está probado; Claude Code, Cursor y OpenCode están instalados, con prueba runtime aplazada y no bloqueante. No se exigen más pruebas funcionales para cerrar la transición metodológica.

La sincronización de las diez delta specs y el archivado requieren aprobación del propietario. El orden, las colisiones comprobadas y las verificaciones posteriores figuran en `changes/migrate-legacy-sdd-baseline/RECONCILIATION-DECISIONS.md`. No se ha sincronizado ni archivado este change.
