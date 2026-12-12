# Auditoría técnica de my-warehouse — 2026-12-11

## Cierre documental — 2026-12-12

Se conserva íntegro el informe y la evidencia de la auditoría inicial. Este cierre registra el resultado de los cinco changes archivados y sus PR; no repite la inspección técnica. Los cinco commits de merge constan como ancestros de `origin/main` en `f9b97087ba228f4d3fad286859bf01367adfc5cc`.

| Hallazgo | Change archivado | PR integrado en `main` | Estado al cierre |
| --- | --- | --- | --- |
| AUD-001 — acceso a fotografías | [secure-private-media](../../../openspec/changes/archive/2026-12-11-secure-private-media/proposal.md) | [#12](https://github.com/raimangsxr/my-warehouse/pull/12), merge 2026-12-11 | **Parcialmente resuelto.** Media privada alojada por la aplicación requiere autorización y no queda en cache PWA. Los enlaces externos de fotografías no heredan esa autorización; riesgo pendiente. |
| AUD-002 — cola offline de Contribuidor | [align-offline-sync-permissions](../../../openspec/changes/archive/2026-12-11-align-offline-sync-permissions/proposal.md) | [#13](https://github.com/raimangsxr/my-warehouse/pull/13), merge 2026-12-11 | **Resuelto.** Push limitado a stock/favoritos propios, con membresía y rol; pull y conflictos privilegiados siguen restringidos. |
| AUD-003 — errores HTTP tratados como desconexión | [align-offline-sync-permissions](../../../openspec/changes/archive/2026-12-11-align-offline-sync-permissions/proposal.md) | [#13](https://github.com/raimangsxr/my-warehouse/pull/13), merge 2026-12-11 | **Resuelto.** Solo fallos de conectividad se encolan; los rechazos HTTP se muestran como errores. |
| AUD-004 — omisión de cambios en pull paginado | [preserve-sync-pagination](../../../openspec/changes/archive/2026-12-12-preserve-sync-pagination/proposal.md) | [#14](https://github.com/raimangsxr/my-warehouse/pull/14), merge 2026-12-12 | **Resuelto.** Cursor seguro, drenaje secuencial y reanudación cubiertos por pruebas. Sigue abierto el riesgo de espera mientras terminan writers concurrentes. |
| AUD-005 — ajuste de stock y auditoría en commits distintos | [make-stock-adjustment-atomic](../../../openspec/changes/archive/2026-12-12-make-stock-adjustment-atomic/proposal.md) | [#15](https://github.com/raimangsxr/my-warehouse/pull/15), merge 2026-12-12 | **Resuelto.** Movimiento, changelog y actividad comparten transacción; la regresión se ejecutó en PostgreSQL 16 en CI. |
| AUD-006 — lectura sin límite antes de validar tamaño | [secure-private-media](../../../openspec/changes/archive/2026-12-11-secure-private-media/proposal.md) | [#12](https://github.com/raimangsxr/my-warehouse/pull/12), merge 2026-12-11 | **Resuelto.** La lectura se limita por bloques al máximo definido y limpia temporales ante rechazo. |
| AUD-007 — gate de migraciones que nunca falla | [validate-release-migrations](../../../openspec/changes/archive/2026-12-12-validate-release-migrations/proposal.md) | [#17](https://github.com/raimangsxr/my-warehouse/pull/17), merge 2026-12-12 | **Resuelto.** La validación de migraciones bloquea ante fallo y se probó en PostgreSQL efímero. La compatibilidad con bases legadas representativas sigue pendiente. |

### Integración y validaciones de los PR

GitHub muestra los cinco PR como **MERGED**. En cada uno, los jobs obligatorios de **PR Quality Gates** —Backend tests, Frontend tests, Frontend build y OpenSpec strict validation— terminaron en **SUCCESS**.

| PR | Evidencia registrada |
| --- | --- |
| [#12](https://github.com/raimangsxr/my-warehouse/pull/12) | 81 pruebas backend y 230 frontend; build de producción, Ruff, OpenSpec strict y diff check aprobados según el PR. |
| [#13](https://github.com/raimangsxr/my-warehouse/pull/13) | 87 backend, 247 frontend; build, Ruff, OpenSpec strict (14/14) y diff check aprobados según el PR. |
| [#14](https://github.com/raimangsxr/my-warehouse/pull/14) | 102 backend (8 con PostgreSQL real), 251 frontend; build, Ruff, OpenSpec strict y diff check aprobados según el PR. |
| [#15](https://github.com/raimangsxr/my-warehouse/pull/15) | La ejecución de **Backend tests** en GitHub usó PostgreSQL 16.16 y Python 3.12.16: **108 passed, 2 warnings**. Se ejecutaron `test_stock_adjustment_atomic.py` y `test_stock_adjustment_atomic_postgres.py`; ambas pasaron. Frontend, build y OpenSpec strict también terminaron en SUCCESS. La revisión archivada que lo marcaba pendiente queda resuelta por esta evidencia. |
| [#17](https://github.com/raimangsxr/my-warehouse/pull/17) | PR Quality Gates completo en SUCCESS; `Validate release` también en SUCCESS. `Build and push release images` quedó **SKIPPED**, esperado para un pull request y sin publicar imágenes. El PR registra 112 backend en PostgreSQL 16, 251 frontend, build, Ruff, actionlint, OpenSpec strict y diff check correctos. |

La prueba negativa del gate de release está documentada en el change archivado `validate-release-migrations`: el workflow rechazó una revisión deliberadamente rota y omitió la publicación de imágenes.

### Riesgos residuales pendientes

El cierre documental de la auditoría no cierra estos riesgos ni afirma su mitigación:

| Riesgo | Estado | Límite conocido |
| --- | --- | --- |
| URLs externas de fotografías | **Pendiente** | El backend no controla autenticación, privacidad ni revocación en el proveedor externo. AUD-001 queda parcialmente resuelto. |
| Pruebas offline en dispositivos reales | **Pendiente de verificación** | Hay regresiones unitarias y de integración; no se completó aceptación en dispositivos, navegadores ni Service Worker reales. |
| Espera de writers durante sync/pull | **Pendiente de evaluación operativa** | La barrera de lectura evita saltos por commits concurrentes y se libera al materializar la página. No se ha medido el tiempo máximo de espera con transacciones largas o carga representativa. |
| Compatibilidad de migraciones con datos legados | **Pendiente de verificación** | El gate prueba base vacía y revisión previa en PostgreSQL efímero, no una copia representativa de datos históricos. |
| Política de sesiones tras cambiar o restablecer contraseña | **Pendiente de decisión de producto** | Según la evidencia original, un access token ordinario ya emitido puede servir hasta su expiración (30 minutos); refresh y sesiones persistentes sí se revocan. La spec no exige revocación inmediata. |
| Otros riesgos del backlog original | **Pendiente / no verificado** | Se mantienen los riesgos de tokens en localStorage y búsqueda sin paginación, y las limitaciones de verificación de advisories, branch protection, Kubernetes y entorno real descritas abajo y en el plan. |

### Validación documental local

- `openspec list`: sin changes activos; las cinco remediaciones constan archivadas.
- `openspec validate --all --strict`: 11 specs aprobadas, 0 errores.
- `git diff --check` y `git diff --cached --check`: correctos, sin errores de whitespace.
- No se modifican código de producto, workflows, Kubernetes ni specs canónicas.

## Resumen ejecutivo de la auditoría inicial (2026-12-11)

Se revisaron las 11 capacidades canónicas OpenSpec, las rutas y servicios FastAPI, el cliente Angular, persistencia, pruebas y configuración de entrega. Se identificaron **7 hallazgos que requieren intervención**: 0 P0, 4 P1, 3 P2. La suite existente pasa, pero no cubre directamente los escenarios que originan estos hallazgos. Las conclusiones sobre el comportamiento derivadas de lectura llevan la marca `CONFIRMADO_POR_CODIGO`; no se presentan como verificación en ejecución.

## Alcance y método

- Rama `chore/audit`, HEAD `98e4f95f5a15a0dddd02fdef155ca45b0cbdb2ce`; árbol inicialmente limpio.
- Lectura completa de `openspec/config.yaml` y de las 11 `openspec/specs/*/spec.md`. La configuración usa `spec-driven`. Los changes previos están archivados; la matriz histórica se utilizó solo para contexto.
- Inspección estática de API, modelos, servicios, rutas, contratos TypeScript, PWA, migraciones, Docker Compose, GitHub Actions y Kubernetes. Sin acceso a servicios, secretos ni datos reales. Kubernetes solo lectura.
- Clasificación: `CONFIRMADO_POR_TEST` = escenario ejecutado con aserción específica; `CONFIRMADO_POR_CODIGO` = trayectoria inequívoca en código; `DIVERGENTE` = conflicto con spec canónica; `SIN_PRUEBA_DIRECTA` = sin aserción específica; `RIESGO_POTENCIAL` = exposición condicionada; `NO_VERIFICABLE` = requiere entorno externo.

## Mapa del sistema

| Capa | Componentes y contratos |
| --- | --- |
| API | FastAPI en `backend/app/main.py`; routers en `backend/app/api/v1/endpoints/` para auth, warehouses, boxes, items, tags, photos, intake, sync, transfer y settings. Dependencias de usuario y rol en `backend/app/api/deps.py`. |
| Persistencia | SQLAlchemy sincrónico, PostgreSQL en despliegue, SQLite en tests; modelos de usuarios, membresías, invitaciones, cajas, artículos, movimientos, favoritos, intake, conflictos y registro de cambios; migraciones Alembic. |
| Cliente | Angular con rutas en `frontend/src/app/routes.ts`, guards e interceptor en `core/`, servicios HTTP y IndexedDB en `services/`, vistas de almacenes, cajas, artículos, perfil, miembros, actividad, settings, conflictos y captura. Los servicios emplean `environment.apiBaseUrl` y tipos TypeScript independientes de esquemas Pydantic. |
| Sesión | JWT access, refresh persistido y revocable; opción «Mantener sesión» con access persistente revocable. Membresía y rol se comprueban en backend por operación. El cliente guarda tokens en localStorage. |
| PWA | Angular Service Worker: assets estáticos, fuentes y `/media/**` en cache; `/api/**` fuera de cache. IndexedDB guarda comandos offline y cursor de sync. |
| Entrega | `docker-compose.yml`, Dockerfiles, workflows `pr-quality-gates.yml`, `release-images.yml` y `bump-app.yml`; manifiestos en `deploy/k8s/`. No se verificó la configuración efectiva del clúster ni la protección remota de `main`. |

## Estado de pruebas y validaciones

| Comando | Resultado | Límite |
| --- | --- | --- |
| `backend/.venv/bin/pytest backend/tests -q` | **79 passed**, 3 advertencias | SQLite y dobles locales; no valida PostgreSQL ni comportamiento en producción. |
| `npm --prefix frontend run test -- --configuration=ci` | **42 archivos, 226 tests passed** | Angular/Vitest con DOM simulado; sin navegador/PWA real. |
| `npm --prefix frontend run build` | Correcto | Compilación, no aceptación funcional. |
| `backend/.venv/bin/ruff check backend` | Correcto | Reglas estáticas configuradas. |
| `openspec validate --all --strict` | **11 specs passed** antes de propuestas | Validez estructural, no funcional. |
| `pytest backend/tests -q` con Python global | No ejecutó suite: falta `pydantic_settings` | Se repitió correctamente con el entorno virtual existente. |

## Hallazgos

### AUD-001 — Fotografías accesibles sin membresía

**Área:** seguridad/PWA; **capacidad:** `boxes-and-items`, `ai-and-intake`, `pwa-and-mobile-ux`; **P1**; **vulnerabilidad**; **CONFIRMADO_POR_CODIGO**, **SIN_PRUEBA_DIRECTA**; **confianza alta**; **impacto alto / probabilidad media**; **L**; se agrupa con AUD-006 por superficie de media.

**Esperado:** una foto de un warehouse privado solo se entrega a un miembro autorizado; tras retirar a un miembro, la siguiente solicitud no debe exponerla. **Observado:** la subida exige membresía en `backend/app/api/v1/endpoints/photos.py:22-27`, pero `backend/app/main.py:41-43` publica todo el árbol `/media` mediante `StaticFiles` sin dependencia de autenticación; `deploy/k8s/ingress.yaml:20-26` enruta esa ruta públicamente y `frontend/ngsw-config.json:45-53` la cachea siete días. Una URL obtenida antes de la retirada puede permanecer utilizable y cacheada. **Reproducción segura propuesta:** subir una foto en la fixture local y solicitar la URL sin Authorization y después de retirar la membresía. **Solución:** entrega autorizada por warehouse, URL/contrato compatible para el cliente y exclusión de media privada de la cache PWA. **Pruebas:** anónimo, otro warehouse, miembro, miembro retirado y cache Service Worker.

### AUD-002 — Cola offline de Contribuidor imposible de enviar

**Área:** autorización/contrato; **capacidad:** `offline-and-sync`, `memberships-and-invitations`; **P1**; **bug y divergencia**; **CONFIRMADO_POR_CODIGO**, **DIVERGENTE**, **SIN_PRUEBA_DIRECTA**; **confianza alta**; **impacto alto / probabilidad alta para Contribuidores offline**; **M**; relacionada con AUD-003.

**Esperado:** el Contribuidor autorizado para ajustar stock y favoritos puede completar el flujo offline limitado de la spec `offline-and-sync`; la spec de roles permite modificar esos datos. **Observado:** Home y detalle encolan comandos para todo miembro (`frontend/src/app/home/home.component.ts:1139-1183`, `frontend/src/app/boxes/box-detail.component.ts:477-520`), pero `backend/app/api/v1/endpoints/sync.py:495-496` exige Administrador para push y `:565-579` para pull. La única acción «Forzar sync» está en Settings (`frontend/src/app/settings/settings.component.ts:246-248`), ruta reservada a Administradores (`frontend/src/app/routes.ts:57`). La cola de un Contribuidor no tiene vía funcional de envío. **Reproducción:** cuenta Contribuidor, fallo de red al ajustar stock, reconexión e intento de acceso a Settings. **Solución:** definir autorización por tipo de comando y usuario para stock/favoritos y ofrecer envío manual al Contribuidor, conservando la administración de pull y conflictos. **Pruebas:** push de Contribuidor, denegación de comandos administrativos, aislamiento entre warehouses y acción manual accesible.

### AUD-003 — Errores HTTP se interpretan como desconexión

**Área:** frontend/integridad; **capacidad:** `offline-and-sync`, `boxes-and-items`; **P1**; **bug y divergencia**; **CONFIRMADO_POR_CODIGO**, **DIVERGENTE**, **SIN_PRUEBA_DIRECTA**; **confianza alta**; **impacto alto / probabilidad media**; **S**; conviene implementar junto a AUD-002.

**Esperado:** la cola offline solo recibe comandos fallidos por conectividad; 400/403/404/409/500 muestran error y no simulan éxito. **Observado:** los callbacks `error` sin inspección del tipo/status en `frontend/src/app/home/home.component.ts:1150-1158,1173-1182` y `frontend/src/app/boxes/box-detail.component.ts:488-496,511-519` encolan y actualizan la UI ante cualquier error, incluso rechazo de autorización o validación. **Reproducción:** responder HTTP 403 al ajuste en un test de componente. **Solución:** clasificar fallo de red (`status=0`) y evitar optimismo/cola ante errores de aplicación; ofrecer error visible y conservar estado anterior. **Pruebas:** fallo de red, 400, 403, 409, 500 en ambas vistas.

### AUD-004 — Pull incremental omite cambios al superar 500 registros

**Área:** integridad/sync; **capacidad:** `offline-and-sync`; **P1**; **bug**; **CONFIRMADO_POR_CODIGO**, **SIN_PRUEBA_DIRECTA**; **confianza alta**; **impacto alto / probabilidad media en warehouses activos**; **M**; debe preceder a validar reanudación del cliente.

**Esperado:** cada cambio posterior a `since_seq` se entrega en una página o queda disponible en páginas siguientes. **Observado:** `backend/app/api/v1/endpoints/sync.py:581-585` limita a 500 filas, pero `:594-616` devuelve `last_seq` como máximo global; `frontend/src/app/services/sync.service.ts:114-126` persiste ese valor. Con 501 cambios, el 501.º no se entrega y el siguiente pull lo salta. **Reproducción:** crear 501 cambios en DB de prueba y paginar desde cero. **Solución:** cursor de última fila entregada, indicador de más páginas y drenaje seguro en cliente; conservar compatibilidad del campo `last_seq`. **Pruebas:** 0, 500, 501, 1001 cambios y reintento tras interrupción.

### AUD-005 — Movimiento de stock confirmado antes de registrar auditoría

**Área:** integridad/transacción; **capacidad:** `boxes-and-items`, `offline-and-sync`; **P2**; **bug de atomicidad**; **CONFIRMADO_POR_CODIGO**, **SIN_PRUEBA_DIRECTA**; **confianza alta**; **impacto medio / probabilidad baja**; **S**; independiente.

**Esperado:** movimiento, changelog y actividad son una unidad transaccional. **Observado:** `backend/app/api/v1/endpoints/items.py:669-701` confirma `StockMovement` en `db.commit()` y solo después añade changelog y actividad y hace otro commit. Un fallo en la segunda confirmación deja stock cambiado sin los registros correspondientes. El `IntegrityError` del primer commit se ignora en bloque, sin discriminar causa. **Reproducción:** inyectar fallo en el segundo commit en fixture local y consultar movimientos/log. **Solución:** una transacción con constraint de idempotencia y recuperación específica de duplicados. **Pruebas:** fallo parcial y repetición del mismo `command_id`.

### AUD-006 — La subida lee el archivo completo antes de limitarlo

**Área:** seguridad/fiabilidad; **capacidad:** `ai-and-intake`, `boxes-and-items`; **P2**; **riesgo de disponibilidad**; **CONFIRMADO_POR_CODIGO**, **SIN_PRUEBA_DIRECTA**; **confianza media en el riesgo global (alta en el mecanismo)**; **impacto medio / probabilidad media**; **S**; independiente.

**Esperado:** límite de 10 MiB aplicado durante lectura, con consumo acotado. **Observado:** `backend/app/api/v1/endpoints/photos.py:34-38` usa `await file.read()` sin tamaño y comprueba después. Solicitudes autenticadas grandes pueden ocupar memoria proporcional al cuerpo antes del rechazo. **Reproducción:** archivo local >10 MiB con medición de memoria, sin servicio real. **Solución:** lectura por bloques con límite temprano, cierre/limpieza en error. **Pruebas:** límite exacto, exceso y concurrencia acotada.

### AUD-007 — El control de migración de release nunca bloquea

**Área:** CI/release; **capacidad:** `runtime-and-release`; **P2**; **defecto de gate**; **CONFIRMADO_POR_CODIGO**, **SIN_PRUEBA_DIRECTA**; **confianza alta**; **impacto medio / probabilidad media**; **S**; independiente.

**Esperado:** una verificación de migraciones fallida hace fallar el release, dentro de un entorno de prueba sin base real. **Observado:** `.github/workflows/release-images.yml:37-38` ejecuta `alembic ... current || true`, que siempre finaliza con éxito; además `current` no prueba que la migración pueda aplicarse. **Solución:** validar cadena de revisiones y upgrade en PostgreSQL efímero del workflow antes de publicar imágenes. **Pruebas:** workflow con revisión rota y migración aplicable. La ejecución real del workflow es `NO_VERIFICABLE` localmente.

## Análisis específico de revocación tras cambio de contraseña

`backend/app/api/v1/endpoints/auth.py:274-277,293-299` revoca refresh y access persistentes almacenados. Los access ordinarios tienen expiración de 30 minutos (`backend/app/services/security.py:21-30`, `backend/app/core/config.py:12`) y `get_current_user` solo consulta la tabla de revocación para `remember_me` (`backend/app/api/deps.py:20-37`). Por tanto, un access ordinario ya emitido puede seguir sirviendo hasta expirar tras reset/cambio de contraseña: **CONFIRMADO_POR_CODIGO, SIN_PRUEBA_DIRECTA**. El contrato canónico `identity-and-profile` promete cambio/recuperación y sesiones opcionales, pero no revocación inmediata de todos los access. Con ventana acotada de 30 minutos y sin requisito actual más fuerte, se registra como **RIESGO_POTENCIAL P2**, no como bug confirmado ni change automático. Si el producto exige cierre inmediato de todas las sesiones ante restablecimiento por compromiso, habría que definir explícitamente época de credenciales o versión de token y probarla.

## Cobertura OpenSpec y límites

| Capacidad | Evidencia actual | Hueco relevante |
| --- | --- | --- |
| `identity-and-profile` | Tests backend de login, reset, cambio y refresh; frontend de auth | Sin prueba directa del access ordinario tras cambio. |
| `memberships-and-invitations` | Tests de roles e invitaciones | Sync de Contribuidor, AUD-002. |
| `warehouse-lifecycle` | Tests de selección, roles y borrado | Kubernetes/producción no verificables. |
| `boxes-and-items` | Tests de cajas, artículos y stock | Atomicidad AUD-005, privacidad media AUD-001. |
| `search-and-qr` | Tests de búsqueda/QR | Carga y paginación no medidas. |
| `ai-and-intake` | Tests de lotes y fotos | Límite de lectura AUD-006. |
| `offline-and-sync` | Tests de push, conflicto e idempotencia simples | AUD-002/003/004 sin prueba directa. |
| `admin-settings-and-activity` | Tests de SMTP, settings, export/import | Servicios externos no invocados. |
| `pwa-and-mobile-ux` | Tests unitarios PWA y UI | Cache media en navegador real no comprobada. |
| `runtime-and-release` | Build local e inspección de manifiestos | AUD-007; despliegue y protección de main no verificables. |
| `pr-quality-gates` | Workflow inspeccionado y comandos locales ejecutados | Estado remoto de branch protection no consultado. |

No se ejecutaron pruebas contra PostgreSQL, navegador real, Service Worker operativo, clúster, correo, IA ni servicios externos. La vulnerabilidad de dependencias no se afirmó: no se realizó consulta fiable a advisories y las versiones instaladas pueden diferir de las resueltas en CI. La falta de test directo por sí sola no se clasificó como defecto.

La ejecución local usó Python 3.13 en `backend/.venv` y Node 24, mientras los workflows fijan Python 3.12 y Node 22. Este resultado no sustituye la ejecución en esas versiones de CI.
