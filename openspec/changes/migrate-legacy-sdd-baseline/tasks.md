# Tasks: migración del baseline SDD

## 1. Inventario y decisiones

- [ ] 1.1 Revisar `openspec/MIGRATION-REVIEW.md` y aprobar la correspondencia final de los 11 cambios históricos, los 2 contratos y las 10 capacidades; los borradores no equivalen a aprobación del baseline.
- [x] 1.2 Registrar las decisiones definitivas del usuario (2026-12-09): OpenSpec 2.3 como única metodología; agentes Codex, Claude Code, Cursor y OpenCode; exclusión de Orca, Spec Kit y gobernanza personalizada; eliminación intencionada de `AGENTS.md` y `specs/` legacy; existe backup del SDD anterior. La CLI local informa 2.3.0 (`openspec --version`).
- [x] 1.3 Identificar changes SDD posteriores a 2026-08-25 ausentes del paquete recibido: `fix-unnamed-intake-batch`, `restore-frontend-test-harness` y `restore-warehouse-version-display` están archivados en `openspec/changes/archive/`.

## 2. Reconciliación de capacidades y hallazgos

- [x] 2.1 Cotejar `identity-and-profile`, `warehouse-lifecycle` y `memberships-and-invitations` con backend, frontend y pruebas de autorización; resultados en `verification-matrix.md`.
- [x] 2.2 Cotejar `boxes-and-items` y `search-and-qr` con rutas API, componentes y pruebas; resultados en `verification-matrix.md`.
- [x] 2.3 Cotejar `ai-and-intake` y `offline-and-sync` con fallbacks, reintentos, casos de error y tests; resultados en `verification-matrix.md`.
- [x] 2.4 Cotejar `admin-settings-and-activity` y `pwa-and-mobile-ux` con configuración, permisos y UX; resultados en `verification-matrix.md`.
- [x] 2.5 Cotejar `runtime-and-release` con Dockerfiles, Compose, Kubernetes, CI y credenciales requeridas sin exponer secretos; resultados en `verification-matrix.md`.
- [x] 2.6 Registrar la auditoría de 73 escenarios y sus discrepancias en `verification-matrix.md`, sin tratar el registro como aprobación del baseline.
- [x] 2.7 Revisar el alcance de las eliminaciones staged de `AGENTS.md`, `.specify`, `.cursor` y `specs/`; el usuario confirmó que son intencionadas y que existe un backup del SDD anterior.
- [x] 2.8 Reparar el harness Vitest en un change independiente, ejecutar las aserciones reales y actualizar la matriz solo con cobertura demostrada. Evidencia: `openspec/changes/archive/2026-12-09-restore-frontend-test-harness/tasks.md` registra 42/42 archivos y 222/222 tests satisfactorios, además del build.
- [x] 2.9 Resolver `ai-and-intake` R04-S01 y `pwa-and-mobile-ux` R05-S01 mediante changes independientes archivados: `fix-unnamed-intake-batch` y `restore-warehouse-version-display`.
- [ ] 2.10 Documentar la compatibilidad `merge` de la API de sincronización y acordar la estrategia operativa para los placeholders de secretos Kubernetes; no retirar compatibilidad ni desplegar placeholders sin evaluación.
- [ ] 2.11 Reconciliar `verification-matrix.md` con los cambios FUNC-01/FUNC-02 ya archivados y reevaluar los escenarios residuales `IMPLEMENTADO_SIN_TEST`, runtime y seguridad. Mantener sin validar los escenarios que carezcan de prueba específica y registrar excepciones con aprobación humana.

## 3. Metodología y controles

- [x] 3.1 Retirar intencionadamente los artefactos SDD anteriores (`AGENTS.md`, `specs/`, `.specify` y reglas heredadas de `.cursor`); existe backup y las rutas antiguas quedan solo como trazabilidad.
- [x] 3.2 Simplificar `openspec/config.yaml` a `schema: spec-driven`; `openspec lifecycle actions` no encuentra acciones y `openspec validate --all --strict` pasa.
- [x] 3.3 Verificar estáticamente OpenSpec 2.3 para Codex, Claude Code, Cursor y OpenCode: marcador `.agents/skills/.openspec-target`, skills propose/apply/archive, enlaces de Claude al árbol común, `openspec update --dry-run --json` sin cambios/notas/fallos y root único en `openspec context --json`. No demuestra carga en la interfaz.
- [ ] 3.4 Ejecutar una prueba runtime en las interfaces de Codex, Claude Code, Cursor y OpenCode e invocar propose, apply y archive mediante sus skills; registrar descubrimiento/ejecución por agente.
- [ ] 3.5 Verificar y conservar en CI los checks exigidos de pruebas backend y frontend, build, cobertura y seguridad/autorización; documentar los comandos reales y exigir aprobación humana antes de aceptar el baseline. No depender de `make check` si no existe.

## 4. Validación, aprobación y archivado

- [x] 4.1 Ejecutar `openspec validate --all --strict` y resolver los hallazgos.
- [x] 4.2 Ejecutar y registrar backend (76 tests), frontend (42 archivos/222 tests), build frontend y `docker compose config`; la validación de configuración Compose no demuestra arranque ni persistencia runtime. Evidencia: `verification-matrix.md`.
- [ ] 4.3 Obtener revisión humana de la trazabilidad, las diferencias residuales, la cobertura, seguridad/autorización y excepciones de riesgo antes de aprobar el baseline.
- [ ] 4.4 Preparar y aprobar el checklist de archivado; solo tras la aprobación, sincronizar las 10 capacidades sin `--skip-specs`, verificar `openspec/specs/` y preservar el historial y el backup del SDD anterior.
