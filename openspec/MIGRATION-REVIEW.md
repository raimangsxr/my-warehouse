# Migracion controlada de Spec Kit a OpenSpec 2.3

## Estado del material recibido (2026-12-09)

Este paquete se genero **solo** a partir de `specs.tar`. No incluye `backend/`,
`frontend/`, `deploy/`, `AGENTS.md`, `.specify/memory/constitution.md`,
`.cursor/rules/`, `Makefile`, CI ni la configuracion real de Orca/Codex.
Por ello los requisitos propuestos son **borradores**, no pruebas del
comportamiento actual ni autorizacion para implementar cambios.

- `specs/contracts/app/contract.md`: contrato activo de comportamiento.
  Ultima actualizacion declarada 2026-08-25.
- `specs/contracts/ops-platform/contract.md`: runtime, local/dev, release.
- `specs/manifest.yml`: once changes completados, ninguno activo.
- `specs/archive/001..011`: once expedientes de cambios historicos.
- `specs/changes/README.md` dice que el ultimo cambio fue 004, pero el
  manifiesto incluye 011; ese README esta obsoleto.
- `specs/README.md` muestra el arbol solo hasta 006 y remite a Spec Kit.
- `specs.md` raiz figura como deprecado; no usarlo como fuente nueva.
- `specs/README.md` establece prioridad codigo > contratos actuales.
- En `specs/archive/001-initial-sdd-baseline/tasks.md` hay una casilla
  sin marcar: borrar el `specs.md` legacy. Se declara opcional; no
  asumir que un change completado implica todas las casillas marcadas.
- Los `context-pack.md` del historico describen el estado de cada
  cambio en su momento: no deben fusionarse como comportamiento actual.

## Decisiones de migracion

1. **No tocar `specs/`** durante la primera fase: preserva el 100% del
   material original para la auditoria y para reversibilidad.
2. `openspec/changes/migrate-legacy-sdd-baseline/` contiene un *change*
   documental activo y drafts de requisitos ADDED por capacidades.
   **No es una lista de funcionalidades a implementar**.
3. Solo despues de verificar y aceptar la correspondencia con codigo,
   archivar el change usando el flujo OpenSpec; las deltas pasarán a
   `openspec/specs/` y se convertiran en la fuente de verdad.
4. Tras la adopcion, pasar la documentacion legacy a modo historico y
   actualizar README, manifest, constitucion, AGENTS y rules externas;
   **solo tras inspeccionarlas y sin crear gates contradictorios**.
5. Conservar `specs/archive/` sin conversion masiva: OpenSpec puede
   consultar esos expedientes por referencia. El historico OpenSpec nuevo
   se guardara en `openspec/changes/archive/`.
6. El funcionamiento de CLI y los skills requiere `openspec init` en el
   repo real; el patch no escribe en `.agents/skills/` ni en Orca.

## Cobertura de los drafts y trazabilidad

| Capability OpenSpec | Fuente legacy principal | Expedientes utiles |
|---|---|---|
| `identity-and-profile` | app: Auth y perfil, Routes | 008 |
| `warehouse-lifecycle` | app: Warehouse, API | 002, 008 |
| `memberships-and-invitations` | app: Warehouse y matriz de permisos | 006, 007, 011 |
| `boxes-and-items` | app: Home, Cajas, Domain Concepts | 001, 008 |
| `search-and-qr` | app: Home, QR | 001 |
| `ai-and-intake` | app: IA, LLM | 009, 010 |
| `offline-and-sync` | app: Client State, API Summary | 001 |
| `admin-settings-and-activity` | app: Ops, SMTP, API | 006, 007 |
| `pwa-and-mobile-ux` | app: PWA, Home, Routes | 004, 008 |
| `runtime-and-release` | ops-platform: completo | 003, 004, 005 |

Los expedientes citados son pistas de auditoria, no una confirmacion
automatica de cobertura total ni sustituyen el contrato consolidado.

## Riesgos que requieren inspeccion real

- `AGENTS.md`, constitucion y reglas Cursor pueden seguir imponiendo
  `active.change` en `specs/manifest.yml` y comandos `/speckit-*`.
  Hasta migrarlos, no asumir que el nuevo flujo sustituye esas reglas.
- No se ha comprobado que 74 tests backend y 214 frontend sigan siendo
  el numero actual; son cifras documentadas en agosto 2026.
- El contrato mezcla comportamiento observable con decisiones de
  implementacion (tablas, librerias, UID, imagenes, deployment). Los
  drafts extraen los contratos verificables. El detalle restante queda
  accesible en la fuente legacy hasta reubicarlo conscientemente.
- El documento legacy registra limitaciones (sin 2FA, sin rate limiting,
  sync manual, sin merge UI, etc.). No son nuevas features del change.
- No se ha comprobado que exista `make check`. Usar los comandos de test
  documentados si no existe.

## Proceso recomendado en el repositorio real

1. Crear una rama; mantener el arbol de trabajo limpio y hacer backup.
2. Instalar OpenSpec CLI 2.3.0, inicializar Codex/Orca segun los tools
   soportados; revisar la limpieza de archivos legacy con dry-run.
3. Aplicar este patch solo si `git apply --check` pasa y no existe
   `openspec/` con contenido que haya que fusionar.
4. Correr `openspec lifecycle actions`, `openspec status --change
   migrate-legacy-sdd-baseline` y `openspec validate --all --strict`.
5. Revisar cada draft contra tests y codigo, completar cobertura y
   registrar decisiones, incluyendo cualquier discrepancia.
6. Inspeccionar y migrar gates en `AGENTS.md`, `.specify/`, `.cursor/`
   antes de abandonar comandos y manifest legacy.
7. Completar tasks, aprobar, archivar **sin `--skip-specs`** y confirmar
   el resultado con `openspec list --specs` y `openspec validate --specs`.
8. Solo entonces retirar la autoridad operativa del SDD anterior. El
   historico se conserva en Git.

### Validaciones de producto documentadas (no ejecutadas aqui)

```sh
(cd backend && uv run pytest)
(cd frontend && npm run test -- --configuration=ci)
(cd frontend && npm run build)
docker compose config
```

OpenSpec `lifecycle` transmite instrucciones a agentes; no ejecuta ni
impone automaticamente quality gates. Configurar CI aparte.
