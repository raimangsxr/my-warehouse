# Decisiones y dependencias para consolidar el baseline OpenSpec

> Estado: las decisiones de metodología, agentes y retirada del SDD anterior están aprobadas por el usuario el 2026-12-09. La aprobación del baseline y su archivado siguen pendientes. Las rutas legacy se conservan como trazabilidad del backup, no como fuentes o instrucciones activas.

## Decisiones aprobadas

- **Metodología:** OpenSpec 2.3 es la única metodología SDD; el proyecto usa el schema estándar `spec-driven`.
- **Agentes:** Codex, Claude Code, Cursor y OpenCode.
- **Sin legado operativo:** no se usa Orca, Spec Kit ni gobernanza personalizada. `specs/` y `AGENTS.md` se eliminaron intencionadamente del checkout; existe backup del SDD anterior.
- **Configuración:** `openspec/config.yaml` contiene únicamente `schema: spec-driven`; `openspec lifecycle actions` no lista hooks.

## Evidencia de auditoría

La `verification-matrix.md` audita diez capacidades, 52 requisitos y 73 escenarios. Su snapshot posterior al arreglo del harness registra 47 `VALIDADO`, 24 `IMPLEMENTADO_SIN_TEST`, 1 `DIVERGENTE` y 1 `NO_IMPLEMENTADO`. Las dos últimas discrepancias corresponden a FUNC-01 y FUNC-02, corregidas luego en changes separados; la matriz aún debe reconciliarse, por lo que estos totales no se presentan como estado actualizado tras esas correcciones.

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
| AGENT-01 | Verificación estática completada | `.agents/skills/.openspec-target` registra Claude Code, Codex, Cursor y OpenCode. Codex, Cursor y OpenCode usan `.agents/skills/`; `.claude/skills/` enlaza a esas mismas skills. Existen propose/apply/archive; `openspec update --dry-run --json` devuelve `changes: []`, `notes: []`, `failures: []`, y `openspec context --json` devuelve el root del proyecto. No se ha ejecutado cada skill desde la interfaz de cada agente; queda pendiente la tarea 3.4. |
| LEGACY-01 | Aprobado | El usuario confirmó la eliminación intencionada de `specs/` y `AGENTS.md` y la existencia del backup. Las rutas históricas están preservadas como referencias de origen en `design.md`. |
| QA-01 | Completado | Change archivado `restore-frontend-test-harness`: 42/42 archivos, 222/222 tests y build satisfactorios; `verification-matrix.md` solo marca escenarios con cobertura directa. |
| FUNC-01 | Completado | Change archivado `fix-unnamed-intake-batch`; fallback aprobado y 18/18 tests. El expediente histórico 009 permanece en el backup. |
| FUNC-02 | Completado | Change archivado `restore-warehouse-version-display`; 10/10 tests, build con `APP_VERSION=1.2.3` y vista compacta 390×844 comprobados. El expediente histórico 004 permanece en el backup. |
| MAT-01 | Pendiente | Reconciliar en la matriz FUNC-01/FUNC-02 y reevaluar los escenarios sin pruebas específicas; no reutilizar los totales previos como estado posterior a esos fixes. Tarea 2.11. |
| API-01 | Pendiente | Documentar la compatibilidad `merge` de la API de sync sin inferir que la UI la expone. Tarea 2.10. |
| SEC-01 | Pendiente | Acordar la gestión operativa de placeholders en `deploy/k8s/secret.yaml`; no tratarlos como secretos reales. Tarea 2.10. |
| OPS-01 | Pendiente | No hay evidencia de arranque/restart Compose, ejecución del workflow release ni despliegue Kubernetes. Mantener sin validar los escenarios runtime correspondientes. Tarea 2.11. |
| CI-01 | Pendiente | Verificar que se conservan los checks de pruebas, build, cobertura y seguridad/autorización y obtener aprobación humana. No crear gates personalizados en OpenSpec. Tareas 3.5 y 4.3. |
| HUM-01 | Pendiente | Revisión humana de trazabilidad, riesgos, cobertura y excepciones antes de aprobar el baseline. Tarea 4.3. |

## Orden de cierre

1. Reconciliar la matriz con FUNC-01/FUNC-02 y revisar los escenarios todavía sin cobertura directa.
2. Resolver o documentar `merge`, secretos Kubernetes y evidencia runtime; mantener los escenarios no probados como no validados.
3. Confirmar los checks CI de pruebas, build, cobertura y seguridad/autorización, y obtener revisión humana.
4. Solo con la aprobación correspondiente, preparar el archivado y sincronizar las diez capacidades sin `--skip-specs`.

## Límites

- No reactivar reglas, manifiestos, hooks ni coordinación del flujo anterior.
- No marcar escenarios como `VALIDADO` solo porque la suite general pasó o OpenSpec strict valida.
- No modificar código ni especificaciones de producto dentro de esta reconciliación documental.
- No archivar el change mientras queden dependencias y aprobación humana pendientes.
- No inventar secretos ni afirmar que placeholders son credenciales filtradas.
