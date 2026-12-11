# Design: baseline del SDD en OpenSpec 2.3

## Context

Este change es documental. El backup del SDD anterior contiene los dos contratos y los once expedientes que sirven como trazabilidad de origen. Sus rutas históricas se conservan en este documento como referencias; `specs/` y `AGENTS.md` fueron eliminados del checkout intencionadamente. No son instrucciones ni fuentes activas.

OpenSpec 2.3 es la única metodología SDD vigente. `openspec/config.yaml` contiene solo `schema: spec-driven`; no hay reglas, operaciones ni lifecycle hooks personalizados. Las diez capacidades se mantienen como delta specs del change hasta completar la revisión y aprobación del baseline.

## Goals / Non-Goals

**Goals:**

- Conservar la trazabilidad entre las diez capacidades y el SDD histórico disponible en el backup.
- Usar los workflows estándar de OpenSpec 2.3 con Codex, Claude Code, Cursor y OpenCode.
- Mantener la evidencia, la cobertura de pruebas, los controles de seguridad y la aprobación humana como condiciones de cierre.

**Non-Goals:**

- Reintroducir Spec Kit, Orca, `AGENTS.md`, los archivos `specs/` eliminados o gates personalizados.
- Cambiar código de producto o modificar especificaciones en esta actualización documental.
- Tratar una validación estática como prueba de ejecución en una interfaz de agente.

## Decisions

1. **Metodología única.** Usar OpenSpec 2.3 con el schema estándar `spec-driven`. La configuración del proyecto conserva solo ese schema; las reglas de CI y la revisión humana se gestionan fuera de hooks personalizados.
2. **Cuatro agentes.** Codex, Cursor y OpenCode usan las skills del árbol compartido `.agents/skills/`; Claude Code enlaza sus skills desde `.claude/skills/` al mismo árbol. `.agents/skills/.openspec-target` registra `codex`, `cursor`, `opencode` y `claude own-files`. Las skills oficiales `openspec-propose`, `openspec-apply-change` y `openspec-archive-change` están presentes.
3. **Verificación estática, no runtime.** `openspec --version` informa 2.3.0; `openspec update --dry-run --json` no detectó cambios, notas ni fallos; `openspec context --json` resuelve el root del proyecto. Esto confirma los archivos y el root compartido. Codex está probado; Claude Code, Cursor y OpenCode quedan con prueba runtime aplazada y no bloqueante.
4. **Retirada intencionada del SDD anterior.** `specs/` y `AGENTS.md` se eliminaron del checkout, y existe backup. Los nombres de archivos, contratos y changes antiguos que aparecen abajo solo permiten rastrear la procedencia; no restablecen el flujo anterior.
5. **Cambios de producto separados.** Los hallazgos funcionales R04-S01 de `ai-and-intake` y R05-S01 de `pwa-and-mobile-ux` se corrigieron en changes independientes archivados. Sus expedientes históricos se conservaron en el backup.
6. **Cierre con evidencia.** `openspec validate --all --strict` valida estructura, no equivalencia de comportamiento. La matriz y los checks CI están documentados; la revisión del propietario y la aceptación de riesgos siguen pendientes antes de sincronizar y archivar.

## Trazabilidad de las delta specs

Las siguientes rutas son nombres de origen tal como existían en el SDD respaldado. No implican que esos archivos sigan en el checkout ni que sus reglas continúen vigentes. Los números de change identifican expedientes históricos.

- `admin-settings-and-activity`: ajustes administrativos y actividad. Origen: `specs/contracts/app/contract.md`, Ops, matriz de permisos y API Summary; change `006`.
- `ai-and-intake`: enriquecimiento IA e intake. Origen: `specs/contracts/app/contract.md`, IA, LLM y Domain Concepts; changes `009` y `010`.
- `boxes-and-items`: cajas, artículos y stock. Origen: `specs/contracts/app/contract.md`, Domain Concepts, Home, Cajas y Data Model.
- `identity-and-profile`: identidad, sesiones y perfil. Origen: `specs/contracts/app/contract.md`, Auth y perfil, Routes y Client State; change `008-warehouse-navigation-profile`.
- `memberships-and-invitations`: membresías, roles e invitaciones. Origen: `specs/contracts/app/contract.md`, Warehouse y matriz de permisos; changes `006`, `007` y `011`.
- `offline-and-sync`: cola offline y sincronización. Origen: `specs/contracts/app/contract.md`, Purpose, Client State, API Summary y Feature Status.
- `pwa-and-mobile-ux`: PWA y experiencia móvil. Origen: `specs/contracts/app/contract.md`, PWA, Home, Warehouse y Feature Status; changes `004` y `008`.
- `runtime-and-release`: ejecución local y despliegue. Origen: `specs/contracts/ops-platform/contract.md`; changes `003`, `004` y `005`.
- `search-and-qr`: búsqueda, etiquetas y QR. Origen: `specs/contracts/app/contract.md`, Home, QR y API Summary.
- `warehouse-lifecycle`: ciclo de vida de warehouses. Origen: `specs/contracts/app/contract.md`, Warehouse y Routes; changes `002-delete-warehouse` y `008-warehouse-navigation-profile`.

## Risks / Trade-offs

- La `verification-matrix.md` registra 50/73 escenarios `VALIDADO` y 23/73 `IMPLEMENTADO_SIN_TEST`, sin divergentes ni no implementados. Los 23 quedan como backlog de prueba directa y no bloquean el cierre metodológico.
- Codex está probado; Claude Code, Cursor y OpenCode están instalados, con prueba runtime aplazada y no bloqueante.
- `merge` fue retirado por un change archivado. Kubernetes está fuera del alcance de este cierre; sus placeholders siguen como riesgo conocido. Los escenarios runtime de Compose y release sin prueba directa permanecen en el backlog, sin exigir nuevas pruebas para esta migración.
- OpenSpec strict no sustituye pruebas, cobertura, revisión de seguridad/autorización ni aprobación humana.

## Rollback

El backup existente conserva el SDD anterior. Una reversión requeriría una operación Git coordinada y restaurar el material desde ese backup; no se mantiene una segunda metodología activa como mecanismo de rollback.
