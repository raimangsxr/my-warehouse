# Decisiones y dependencias para consolidar el baseline OpenSpec

> Estado: las decisiones de metodología, agentes y retirada del SDD anterior se aprobaron el 2026-12-09. Las decisiones de reconciliación de API y Kubernetes del 2026-12-11 completan la tarea 2.10. El propietario aprobó explícitamente el baseline y sus excepciones documentadas el 2026-12-11; el change permanece activo porque el archivado se excluyó expresamente de esta sincronización. Las rutas legacy se conservan como trazabilidad del backup, no como fuentes o instrucciones activas.

## Decisiones aprobadas

- **Metodología:** OpenSpec 2.3 es la única metodología SDD; el proyecto usa el schema estándar `spec-driven`.
- **Agentes:** Codex, Claude Code, Cursor y OpenCode.
- **Sin legado operativo:** no se usa Orca, Spec Kit ni gobernanza personalizada. `specs/` y `AGENTS.md` se eliminaron intencionadamente del checkout; existe backup del SDD anterior.
- **Configuración:** `openspec/config.yaml` contiene únicamente `schema: spec-driven`; `openspec lifecycle actions` no lista hooks.
- **API de sincronización:** `merge` se retiró mediante el change archivado `openspec/changes/archive/2026-12-11-remove-unsupported-sync-merge/`; `keep_server` y `keep_client` son las resoluciones admitidas.
- **Kubernetes y placeholders:** se mantiene la configuración Kubernetes actual, sin modificar manifiestos ni despliegues. Los placeholders versionados en `deploy/k8s/secret.yaml` son un riesgo conocido pendiente de revisión futura; su seguridad no se ha validado.
- **Aprobación del baseline (2026-12-11):** el propietario aprobó explícitamente el baseline y sus excepciones documentadas: 23 escenarios `IMPLEMENTADO_SIN_TEST`, AUTH-01, riesgo Kubernetes/placeholders y verificaciones runtime aplazadas de tres agentes y de despliegue. Esta aceptación no constituye evidencia adicional de pruebas, seguridad ni funcionamiento runtime.

## Evidencia de auditoría

La `verification-matrix.md` audita diez capacidades, 52 requisitos y 73 escenarios. La reconciliación del `2026-12-11` integra FUNC-01/FUNC-02 y deja 50 `VALIDADO`, 23 `IMPLEMENTADO_SIN_TEST`, 0 `DIVERGENTE` y 0 `NO_IMPLEMENTADO`. Se revisaron los 24 casos sin test del snapshot anterior; R06-S01 de `runtime-and-release` se valida por el build versionado de FUNC-02 y los otros 23 conservan su estado con la prueba mínima y el riesgo documentados.

- Backend: 76 tests satisfactorios.
- Frontend: 42/42 archivos y 222/222 tests satisfactorios tras `restore-frontend-test-harness`; los resultados no validan escenarios sin aserción específica.
- Build frontend: PASS.
- `docker compose config -q`: PASS con `.env`; valida configuración, no arranque ni persistencia runtime.
- `docker compose --env-file /dev/null config -q`: fallo esperado por variables obligatorias ausentes.

## Registro de decisiones y dependencias

| ID | Estado | Evidencia y trabajo restante |
|---|---|---|
| SDD-01 | Aprobado | OpenSpec 2.3 y `spec-driven` son la única metodología. Strict valida la estructura, no el comportamiento. |
| CFG-01 | Completado | `openspec/config.yaml` contiene solo `schema: spec-driven`; `openspec lifecycle actions` informa que no hay acciones configuradas. Corresponde a la tarea 3.2. |
| AGENT-01 | Codex probado; tres runtimes aplazados | `.agents/skills/.openspec-target` registra Claude Code, Codex, Cursor y OpenCode. Codex, Cursor y OpenCode usan `.agents/skills/`; `.claude/skills/` enlaza a esas mismas skills. Existen propose/apply/archive; `openspec update --dry-run --json` devuelve `changes: []`, `notes: []`, `failures: []`, y `openspec context --json` devuelve el root del proyecto. Codex está probado; Claude Code, Cursor y OpenCode están instalados. Su prueba runtime queda aplazada como backlog no bloqueante. |
| LEGACY-01 | Aprobado | El usuario confirmó la eliminación intencionada de `specs/` y `AGENTS.md` y la existencia del backup. Las rutas históricas están preservadas como referencias de origen en `design.md`. |
| QA-01 | Completado | Change archivado `restore-frontend-test-harness`: 42/42 archivos, 222/222 tests y build satisfactorios; `verification-matrix.md` solo marca escenarios con cobertura directa. |
| FUNC-01 | Completado | Change archivado `fix-unnamed-intake-batch`; fallback aprobado y 18/18 tests. El expediente histórico 009 permanece en el backup. |
| FUNC-02 | Completado | Change archivado `restore-warehouse-version-display`; 10/10 tests, build con `APP_VERSION=1.2.3` y vista compacta 390×844 comprobados. El expediente histórico 004 permanece en el backup. |
| MAT-01 | Completado (2026-12-11) | `verification-matrix.md` reconcilia AI/intake R04-S01 y PWA R05-S01 como `VALIDADO`, y runtime R06-S01 como `VALIDADO` por build `APP_VERSION=1.2.3` y renderizado. Revisa los 24 casos previos sin test; 23 siguen `IMPLEMENTADO_SIN_TEST` con prueba mínima/riesgo, y se documentan límites runtime, seguridad y cobertura. Totales: 50/23/0/0. Las decisiones vigentes de API y Kubernetes para 2.10 quedan registradas en este documento; la matriz no se modifica en este alcance. |
| API-01 | Completado (2026-12-11) | El change archivado `2026-12-11-remove-unsupported-sync-merge` documenta la retirada de `merge`, el HTTP 422 para esa opción y la conservación de `keep_server` y `keep_client`. Tarea 2.10. |
| SEC-01 | Riesgo conocido; revisión futura pendiente (decisión documentada 2026-12-11) | Mantener la configuración Kubernetes actual sin cambios de manifiestos ni despliegues. Los placeholders de `deploy/k8s/secret.yaml` quedan registrados como riesgo conocido; no se han evaluado ni validado como seguros. Tarea 2.10. |
| OPS-01 | Pendiente | No hay evidencia de arranque/restart Compose, inspección de usuarios efectivos, ejecución del workflow release ni despliegue Kubernetes. Mantener sin validar runtime R01-S01, R02-S01, R03-S01, R04-S01, R05-S01 y R07-S01; R06-S01 se validó con evidencia versionada dirigida. Tarea 2.11 documenta este límite. |
| CI-01 | Completado | PR #11: Backend tests, Frontend tests, Frontend build y OpenSpec strict validation en `SUCCESS` (run 48676479122). Las suites existentes incluyen pruebas de autorización; la cobertura se recoge cuando existe, sin umbral obligatorio. `main` exige los cuatro estados y PR mediante ruleset 29241840; no exige aprobaciones automáticas (0). La revisión del propietario consta en HUM-01. |
| HUM-01 | Aprobado (2026-12-11) | El propietario aprobó explícitamente el baseline y las excepciones documentadas de trazabilidad, cobertura, seguridad/autorización y runtime. Los riesgos y verificaciones aplazadas mantienen su estado; tarea 4.3 completada. |

## Orden de cierre

La correspondencia de los 11 expedientes, 2 contratos y 10 capacidades está revisada en `openspec/MIGRATION-REVIEW.md`. Los cuatro checks del PR #11 y el ruleset de `main` están comprobados. La aprobación del propietario consta arriba. Las diez capacidades se sincronizaron el 2026-12-11 mediante siete specs nuevas y tres fusiones aditivas; el checklist operativo figura al final de este documento. El archivado sigue pendiente por instrucción expresa del propietario.

## Límites

- No reactivar reglas, manifiestos, hooks ni coordinación del flujo anterior.
- No marcar escenarios como `VALIDADO` solo porque la suite general pasó o OpenSpec strict valida.
- La aprobación documental no autoriza cambios de código o manifiestos; la sincronización de specs se registra por separado.
- No archivar el change en esta ejecución; el propietario pidió mantenerlo activo.
- No inventar secretos ni afirmar que placeholders son credenciales filtradas.
- La decisión sobre placeholders no valida su seguridad; mantener este riesgo pendiente de revisión futura.

## Colisiones y comportamiento consolidado

- Las diez deltas usan títulos de requisito distintos entre sí. Las siete capacidades sin spec canónica crean una spec nueva.
- `ai-and-intake`: conservar íntegro el requisito canónico `Título neutral para lotes sin nombre`, incluidos listado, detalle y confirmación de borrado. El requisito baseline `Identificar caja destino del lote` trata la caja destino, no el título del lote; se añade sin sustituir el anterior.
- `offline-and-sync`: conservar `Rechazar merge en la API de resolución` (HTTP 422 sin cambios de estado) y añadir los cuatro requisitos baseline. `Resolución limitada de conflictos` solo ofrece `keep_server` y `keep_client`; no rehabilita `merge`.
- `runtime-and-release`: conservar `Mostrar la versión incluida en el frontend`, incluidos `dev` y viewport compacto. `Version de frontend incorporada en build` trata el valor incorporado al bundle y es complementario. La delta de Kubernetes es documentación del baseline; no autoriza cambios de manifiestos ni pruebas de cluster.
- `pr-quality-gates` procede de un change archivado y no pertenece a estas diez deltas; conservarlo sin cambios.

## Hallazgos pendientes y backlog no bloqueante

- **AUTH-01, sesiones tras contraseña:** `reset-password` y `change-password` revocan todos los registros `RefreshToken` del usuario. La autenticación de access persistente consulta ese registro y lo rechaza tras la revocación; el refresh también queda revocado. Un access token estándar ya emitido se valida por firma y expiración y puede permanecer utilizable hasta vencer. Los tests actuales prueban cambio de contraseña y login con contraseña nueva, pero no afirman ambos tipos de sesión ya emitidos tras el cambio. Registrar para revisión de política y prueba dirigida posterior; no se modifica código ni se crea requisito en este baseline.
- Los 23 escenarios `IMPLEMENTADO_SIN_TEST` siguen en la matriz con riesgo y prueba dirigida sugerida. No son condición para el cierre metodológico.
- La prueba runtime de Claude Code, Cursor y OpenCode y las comprobaciones Compose/release pendientes quedan aplazadas. Kubernetes permanece fuera de alcance; los placeholders no están validados como seguros.

## Checklist y orden seguro de sincronización/archivado

1. Aprobación explícita del propietario registrada el 2026-12-11 para trazabilidad, 23 escenarios pendientes, AUTH-01, riesgo Kubernetes y aplazamiento runtime de tres agentes. Comprobar de nuevo que los cuatro checks del PR #11 corresponden al commit que se vaya a integrar.
2. Sincronización realizada el 2026-12-11: siete capacidades sin spec canónica creadas; `ai-and-intake`, `offline-and-sync` y `runtime-and-release` fusionadas de forma aditiva, conservando los tres requisitos y escenarios canónicos. No se usó `--skip-specs`.
3. Verificación realizada el 2026-12-11: los diez archivos están en `openspec/specs/`, los tres requisitos canónicos preexistentes y `pr-quality-gates` se conservan; `openspec validate --all --strict` y `git diff --check` pasan. No se hallaron requisitos duplicados.
4. Archivado pendiente y excluido expresamente de esta ejecución; conservar historial y backup. No hacer commit ni merge en esta ejecución.
