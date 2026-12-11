# Matriz de verificación del baseline OpenSpec

> Estado: **RECONCILIADA** contra el checkout del `2026-12-11` (HEAD `452c84d`), a partir de la auditoría base `a8b22dd213b6c9c2ed06a192367d3c48835ec0df` y la evidencia posterior de `restore-frontend-test-harness`, `fix-unnamed-intake-batch` y `restore-warehouse-version-display`. Esta matriz no modifica requisitos ni lógica de producto.

## Alcance y reglas de auditoría

- Se revisaron las 10 capacidades, 52 requisitos y 73 escenarios de este change.
- Las referencias a contratos que aparecen como `HEAD:specs/...` se consultaron con `git show` porque el estado de trabajo contiene su eliminación staged como parte de la migración. No se modificaron esos contratos.
- `VALIDADO` exige una prueba ejecutada con resultado satisfactorio o una comprobación directa de configuración que cubra el escenario. `IMPLEMENTADO_SIN_TEST` significa que existe evidencia de código/configuración, pero no una prueba ejecutada fiable para el escenario completo.
- `DIVERGENTE` indica contradicción observable entre implementación, prueba y contrato/spec. `NO_IMPLEMENTADO` indica que no se encontró la implementación esperada. `NO_CONCLUYENTE` se reserva para evidencia insuficiente o contradictoria; no se ha usado en esta matriz.
- `OBSOLETO` no se asigna automáticamente. Las posibles obsolescencias se marcan como propuesta pendiente de aprobación humana.
- `BE-76` abrevia la ejecución completa del backend: `76 passed, 3 warnings`.
- `FE-222` significa que `frontend` ejecutó `npm run test -- --configuration=ci` con 42/42 archivos y 222/222 tests satisfactorios después del arreglo del harness. Solo se usa para filas cuya prueba referenciada realmente cubre el escenario; la suite completa por sí sola no convierte evidencia estática o cobertura parcial en `VALIDADO`.
- `FUNC-01` registra la evidencia dirigida de `fix-unnamed-intake-batch` (18/18 tests): nombre alternativo, ausencia del ID técnico y confirmaciones de borrado en lista/detalle.
- `FUNC-02` registra la evidencia dirigida de `restore-warehouse-version-display` (10/10 tests), build con `APP_VERSION=1.2.3` y revisión de `/app/warehouses` en viewport 390×844.
- No se ha inventado evidencia negativa: cuando la conclusión es ausencia de una pieza, se indican los archivos inspeccionados y la búsqueda/configuración que la sustenta.

## Estado general

| Métrica | Resultado |
|---|---:|
| Capacidades | 10 |
| Requisitos | 52 |
| Escenarios | 73 |
| VALIDADO | **50 / 73** |
| IMPLEMENTADO_SIN_TEST | **23 / 73** |
| DIVERGENTE | **0 / 73** |
| NO_IMPLEMENTADO | **0 / 73** |
| NO_CONCLUYENTE | **0 / 73** |

### Cobertura por capacidad

| Capacidad | Req. | Esc. | VALIDADO | IMPLEMENTADO_SIN_TEST | DIVERGENTE | NO_IMPLEMENTADO |
|---|---:|---:|---:|---:|---:|---:|
| `admin-settings-and-activity` | 6 | 6 | 4 | 2 | 0 | 0 |
| `ai-and-intake` | 5 | 7 | 5 | 2 | 0 | 0 |
| `boxes-and-items` | 5 | 7 | 6 | 1 | 0 | 0 |
| `identity-and-profile` | 4 | 6 | 3 | 3 | 0 | 0 |
| `memberships-and-invitations` | 6 | 11 | 11 | 0 | 0 | 0 |
| `offline-and-sync` | 4 | 6 | 3 | 3 | 0 | 0 |
| `pwa-and-mobile-ux` | 5 | 6 | 4 | 2 | 0 | 0 |
| `runtime-and-release` | 8 | 8 | 2 | 6 | 0 | 0 |
| `search-and-qr` | 4 | 6 | 2 | 4 | 0 | 0 |
| `warehouse-lifecycle` | 5 | 10 | 10 | 0 | 0 | 0 |
| **Total** | **52** | **73** | **50** | **23** | **0** | **0** |

## Resultados de pruebas y comprobaciones

| Comprobación | Resultado observado | Interpretación |
|---|---|---|
| `openspec validate --all --strict` | **PASS**, 5/5 elementos (`spec/ai-and-intake`, `change/migrate-legacy-sdd-baseline`, `spec/offline-and-sync`, `spec/pr-quality-gates`, `spec/runtime-and-release`) | La estructura OpenSpec es válida; no demuestra comportamiento de producto. |
| `UV_CACHE_DIR=/private/tmp/my-warehouse-uv-cache uv run pytest` | **PASS: 76 passed, 3 warnings** | Suite backend ejecutada completa. Las advertencias son de compatibilidad/deprecación, no fallos de tests. |
| `frontend` `npm run test -- --configuration=ci` | **PASS: 42/42 ficheros, 222/222 tests** | Las aserciones reales se ejecutaron después del fallback condicional de `localStorage`; no aparecieron fallos funcionales. Persisten solo warnings de entorno y errores simulados esperados en pruebas. |
| `fix-unnamed-intake-batch` (FUNC-01) | **PASS: 18/18 tests dirigidos** | Tests de lista/detalle cubren nombres ausentes o en blanco, omisión del ID técnico y texto de borrado; evidencia registrada en `RECONCILIATION-DECISIONS.md` y el change archivado. |
| `restore-warehouse-version-display` (FUNC-02) | **PASS: 10/10 tests dirigidos**, build con `APP_VERSION=1.2.3` y revisión visual 390×844 | El footer renderiza la versión del bundle y respeta el espacio inferior; la ejecución del workflow real y la publicación de imagen siguen fuera de esta comprobación. |
| `frontend` `npm run build` | **PASS**, build Angular completado en `frontend/dist/my-warehouse` | El build de producción local es reproducible. |
| `docker compose config -q` | **PASS** con `.env` local presente | Valida interpolación/configuración, no arranque ni persistencia real. |
| `docker compose --env-file /dev/null config -q` | **FAIL esperado** por `DATABASE_PASSWORD`, `JWT_SECRET` y `SECRET_ENCRYPTION_KEY` ausentes | Confirma que los secretos requeridos no tienen valores por defecto. |
| `make check` | **No ejecutado: no existe `Makefile`** | No era una comprobación aplicable al checkout auditado. |

Se ejecutó primero la suite backend con el caché UV por defecto y falló por permisos del caché del entorno; al mover únicamente el caché a `/private/tmp` y permitir la instalación de dependencias, la misma suite terminó con 76 pruebas satisfactorias. No se trata como defecto del proyecto.

## Matriz de escenarios

Cada fila corresponde exactamente a un escenario del change. Las referencias de test indican el test que se ejecutó cuando el estado es `VALIDADO`; `FE-222` identifica la ejecución frontend completa que respalda únicamente las filas con cobertura específica.

### `admin-settings-and-activity`

- **Fuente:** `HEAD:specs/contracts/app/contract.md:111-127`, archivos históricos 006/007.
- **Delta:** `openspec/changes/migrate-legacy-sdd-baseline/specs/admin-settings-and-activity/spec.md`.

| ID | Requisito | Escenario | Código / configuración | Prueba / ejecución | Estado | Hallazgo / acción |
|---|---|---|---|---|---|---|
| R01-S01 | Operaciones administrativas protegidas | Contribuidor solicita importación de warehouse | `backend/app/api/v1/endpoints/transfer.py:104-110` exige administrador; `backend/app/api/deps.py:76-96` aplica el guard. | `backend/tests/test_warehouse_roles.py:98-124` cubre denegaciones administrativas, pero no aísla la importación. `BE-76` PASS. | IMPLEMENTADO_SIN_TEST | Falta una prueba específica de importación como contribuidor. |
| R02-S01 | Actividad y papelera accesibles a miembros | Contribuidor consulta actividad | `backend/app/api/v1/endpoints/warehouses.py:614-646`; `frontend/src/app/activity/activity.component.ts:48-69`. | `backend/tests/test_slice5_invites_activity.py:172-211` cubre actividad/restauración con administrador; `frontend/src/app/activity/activity.component.spec.ts:26-48` PASS dentro de `FE-222`, pero no cubre el rol contribuidor. | IMPLEMENTADO_SIN_TEST | La ruta y la carga UI están probadas, pero el papel exacto de contribuidor no tiene prueba ejecutada. |
| R03-S01 | Configuración SMTP por warehouse | Administrador configura SMTP | `backend/app/api/v1/endpoints/settings.py:40-112`; `backend/app/services/smtp_mailer.py:58-106`. | `backend/tests/test_slice6_settings_llm_smtp.py:26-71` y `backend/tests/test_smtp_mailer.py:52-109`; `BE-76` PASS. | VALIDADO | Se verifican modos STARTTLS, SSL y sin cifrado, persistencia y prueba. |
| R04-S01 | Prueba SMTP de entrega real | Servidor SMTP rechaza el mensaje | `backend/app/api/v1/endpoints/settings.py:115-152`; `backend/app/services/smtp_mailer.py:12-25,58-106`. | `backend/tests/test_slice6_settings_llm_smtp.py:74-110` y `backend/tests/test_smtp_mailer.py:111-139`; `BE-76` PASS. | VALIDADO | El error se categoriza y no expone secretos. |
| R05-S01 | Invitación conservada ante error de entrega | Error de entrega de invitación | `backend/app/api/v1/endpoints/warehouses.py:461-550` conserva invitación y URL manual. | `backend/tests/test_slice5_invites_activity.py:89-129`; `BE-76` PASS. El spec frontend de error está en `frontend/src/app/warehouses/warehouses.component.spec.ts:146-165` y pasa dentro de `FE-222`. | VALIDADO | El contrato backend y el manejo UI de conservación del enlace están cubiertos por pruebas ejecutadas. |
| R06-S01 | Exportación e importación controladas | Administrador usa importación | `backend/app/api/v1/endpoints/transfer.py:42-347` exige administrador y valida el documento antes de confirmar. | `backend/tests/test_slice8_export_import.py:29-82`; `BE-76` PASS. | VALIDADO | Round-trip de exportación/importación cubierto. |

### `ai-and-intake`

- **Fuente:** `HEAD:specs/contracts/app/contract.md:102-109,192-200`, archivos históricos 009/010.
- **Delta:** `openspec/changes/migrate-legacy-sdd-baseline/specs/ai-and-intake/spec.md`.

| ID | Requisito | Escenario | Código / configuración | Prueba / ejecución | Estado | Hallazgo / acción |
|---|---|---|---|---|---|---|
| R01-S01 | Crear borrador desde una foto | Flujo de foto individual | `frontend/src/app/items/item-photo-capture.component.ts:24-90,101-180`; `backend/app/api/v1/endpoints/items.py:374-424`. | `backend/tests/test_slice9_item_photo_draft.py:36-80,128-160` PASS dentro de `BE-76`; `frontend/src/app/items/item-photo-capture.component.spec.ts:93-139` PASS dentro de `FE-222` cubre upload, borrador y navegación. | VALIDADO | Backend y flujo UI de foto individual cubiertos por aserciones ejecutadas. |
| R02-S01 | Enriquecimiento de artículos con fallback | Falla el enriquecimiento en un artículo | `backend/app/services/llm_enrichment.py:479-698` implementa cascada y heurística. | `backend/tests/test_llm_enrichment_json_parsing.py:29-86` y `backend/tests/test_slice9_item_photo_draft.py:36-80` cubren fallbacks parciales; `BE-76` PASS, pero no todas las rutas de fallo extremo. | IMPLEMENTADO_SIN_TEST | No se demuestra con una prueba ejecutada el fallo de todos los proveedores y la heurística final en el mismo escenario. |
| R03-S01 | Captura de intake por lotes | Procesamiento de lote | `backend/app/api/v1/endpoints/intake.py:132-175,522-628,845-975`; `backend/app/services/intake_processing.py:42-274`; `frontend/src/app/items/intake-batches.component.ts:100-138,251-314`. | `backend/tests/test_slice10_intake_batch.py:63-140` PASS dentro de `BE-76`; `frontend/src/app/items/intake-batches.component.spec.ts:96-124` PASS dentro de `FE-222` cubre etiquetas y agregados UI, pero no el ciclo completo de procesamiento. | IMPLEMENTADO_SIN_TEST | El ciclo backend está probado y la presentación parcial del estado UI también; falta una aserción del recorrido completo de procesamiento. |
| R03-S02 | Captura de intake por lotes | Fallo de IA en intake | `backend/app/services/intake_processing.py:306-343` marca error sin fallback heurístico para intake. | `backend/tests/test_slice10_intake_batch.py:256-295,298-340`; `BE-76` PASS. | VALIDADO | Se verifica el estado de error y el reintento sin inventar candidatos. |
| R04-S01 | Identificar caja destino del lote | Nombre de caja no disponible | `backend/app/api/v1/endpoints/intake.py:158-175` permite `target_box_name` nulo; `intake-batches.component.ts:288-290` y `item-intake-batch.component.ts:1101` usan `Lote sin nombre` para nombre nulo, vacío o en blanco. | `intake-batches.component.spec.ts:131-168` y `item-intake-batch.component.spec.ts:59-70,104-128`; `FUNC-01` PASS (18/18 tests dirigidos). | VALIDADO | El listado y detalle omiten el ID técnico y las confirmaciones de borrado usan el fallback aprobado. Se resuelve la divergencia del snapshot inicial. |
| R05-S01 | Navegación explícita en lotes | Lote abierto desde una caja | `frontend/src/app/items/intake-batches.component.ts:251-282` conserva `boxId` y construye el retorno a la caja. | `frontend/src/app/items/intake-batches.component.spec.ts:65-75` PASS dentro de `FE-222`. | VALIDADO | El retorno directo a la caja de contexto está cubierto por una aserción UI ejecutada. |
| R05-S02 | Navegación explícita en lotes | Lotes sin caja de contexto | `frontend/src/app/items/intake-batches.component.ts:276-282` usa Home cuando no hay caja. | `frontend/src/app/items/intake-batches.component.spec.ts:77-85` PASS dentro de `FE-222`. | VALIDADO | El retorno directo a Inicio sin contexto de caja está cubierto por una aserción UI ejecutada. |

### `boxes-and-items`

- **Fuente:** `HEAD:specs/contracts/app/contract.md:72-100,139-160`, archivos históricos 001/008.
- **Delta:** `openspec/changes/migrate-legacy-sdd-baseline/specs/boxes-and-items/spec.md`.

| ID | Requisito | Escenario | Código / configuración | Prueba / ejecución | Estado | Hallazgo / acción |
|---|---|---|---|---|---|---|
| R01-S01 | Jerarquía de cajas y caja de entrada | Warehouse nuevo | `backend/app/api/v1/endpoints/warehouses.py:179-225` crea la caja protegida `Entrada de mercancias`. | `backend/tests/test_auth_warehouses.py:12-49` y `backend/tests/test_slice2_boxes_items.py:164-179`; `BE-76` PASS. | VALIDADO | La primera creación y protección de la caja de entrada están cubiertas. |
| R01-S02 | Jerarquía de cajas y caja de entrada | Cambiar jerarquía de cajas | `backend/app/api/v1/endpoints/boxes.py:467-518` valida el nuevo padre y ciclos. | `backend/tests/test_slice2_boxes_items.py:22-73`; `BE-76` PASS. | VALIDADO | Cambio de padre, jerarquía y protección contra ciclos cubiertos. |
| R02-S01 | Navegación y recuentos de cajas | Abrir detalle de caja anidada | `backend/app/api/v1/endpoints/boxes.py:222-290,362-419`; componentes de detalle en `frontend/src/app/boxes/`. | `backend/tests/test_slice2_boxes_items.py:181-236`; `BE-76` PASS. `frontend/src/app/boxes/box-detail.component.spec.ts:28-65` PASS dentro de `FE-222`, pero no ejercita navegación anidada/breadcrumbs. | IMPLEMENTADO_SIN_TEST | El backend y el smoke test de detalle están probados; breadcrumbs y acciones del escenario anidado carecen de aserción específica. |
| R03-S01 | Artículos con metadatos y favoritos | Marcar favorito | `backend/app/api/v1/endpoints/items.py:601-638`; `backend/app/models/item.py` mantiene favorito por usuario. | `backend/tests/test_slice2_boxes_items.py:75-112,144-150`; `BE-76` PASS. | VALIDADO | Favorito por usuario y su lectura están cubiertos. |
| R04-S01 | Stock derivado de movimientos | Ajuste en la ficha de artículo | `backend/app/api/v1/endpoints/items.py:642-721`; `backend/app/models/stock_movement.py` impone idempotencia. | `backend/tests/test_slice2_boxes_items.py:113-129`; `BE-76` PASS. | VALIDADO | Ajustes de una unidad y resultado derivado cubiertos. |
| R04-S02 | Stock derivado de movimientos | Guardar entrada de lote | `backend/app/api/v1/endpoints/intake.py:845-975` crea el movimiento inicial. | `backend/tests/test_slice10_intake_batch.py:198-253`; `BE-76` PASS. | VALIDADO | La cantidad guardada se refleja en stock. |
| R05-S01 | Acciones masivas y papelera | Acción masiva | `backend/app/api/v1/endpoints/items.py:724-837`; `frontend/src/app/home/home.component.ts:1234-1298`. | `backend/tests/test_slice2_boxes_items.py:131-161`; `BE-76` PASS. `frontend/src/app/home/home.component.spec.ts:136-204` PASS dentro de `FE-222` cubre mover, borrar y marcar favoritos en lote. | VALIDADO | Operaciones masivas backend y UI cubiertas por pruebas ejecutadas. |

### `identity-and-profile`

- **Fuente:** `HEAD:specs/contracts/app/contract.md:44-47,131-137`, archivo histórico 008.
- **Delta:** `openspec/changes/migrate-legacy-sdd-baseline/specs/identity-and-profile/spec.md`.

| ID | Requisito | Escenario | Código / configuración | Prueba / ejecución | Estado | Hallazgo / acción |
|---|---|---|---|---|---|---|
| R01-S01 | Autenticación y recuperación de cuenta | Usuario solicita recuperación de contraseña | `backend/app/api/v1/endpoints/auth.py:230-301`; `backend/app/schemas/auth.py:31-34` documenta el token de desarrollo. | `backend/tests/test_auth_warehouses.py:52-93`; `BE-76` PASS. | VALIDADO | Solicitud, reset y cambio de contraseña cubiertos. |
| R02-S01 | Sesión persistente opcional | Autenticación con sesión persistente | `backend/app/services/security.py:21-44`; `backend/app/api/v1/endpoints/auth.py:121-203`; `frontend/src/app/services/auth.service.ts:132-184`. | `backend/tests/test_auth_warehouses.py:96-189`; `BE-76` PASS. | VALIDADO | Token persistente sin expiración de acceso y refresh protegido cubiertos. |
| R02-S02 | Sesión persistente opcional | Respuesta no autorizada sin sesión persistente | `frontend/src/app/core/auth.interceptor.ts:10-75` limpia tokens y redirige; `frontend/src/app/core/auth.interceptor.spec.ts:47-76`. | `frontend/src/app/core/auth.interceptor.spec.ts:47-76` PASS dentro de `FE-222`; la aserción verifica limpieza y redirección en 401 sin sesión persistente. | VALIDADO | El interceptor ejecutado conserva la sesión persistente opcional y redirige cuando no hay refresh válido. |
| R03-S01 | Perfil independiente del warehouse | Editar perfil sin warehouse seleccionado | `backend/app/api/v1/endpoints/auth.py:304-321`; `frontend/src/app/routes.ts:40-41`; `frontend/src/app/profile/profile.component.ts:45-68,164-192`. | `backend/tests/test_warehouse_navigation_profile.py:51-85`; `BE-76` PASS. `frontend/src/app/profile/profile.component.spec.ts:47-62` PASS dentro de `FE-222` cubre perfil editable/read-only, pero usa un warehouse por defecto y no demuestra el contexto sin selección. | IMPLEMENTADO_SIN_TEST | API y UI están cubiertas parcialmente; el escenario exacto sin warehouse seleccionado aún no tiene aserción completa. |
| R04-S01 | Redirecciones autenticadas compatibles | Acceso a raíz sin autenticación | `frontend/src/app/routes.ts:61`; `frontend/src/app/core/auth.guard.ts:6-15`. | `frontend/src/app/routes.spec.ts:5-27` PASS dentro de `FE-222`, pero solo comprueba la configuración de redirect y no ejecuta el guard con una sesión real. | IMPLEMENTADO_SIN_TEST | Redirección estática comprobada; falta una aserción de navegación con el guard ejecutado. |
| R04-S02 | Redirecciones autenticadas compatibles | Ruta antigua de warehouses | `frontend/src/app/routes.ts:34` redirige `/warehouses` a `/app/warehouses`. | `frontend/src/app/routes.spec.ts:5-27` PASS dentro de `FE-222`, pero no aísla el alias `/warehouses`. | IMPLEMENTADO_SIN_TEST | La ruta existe y la suite pasa, pero falta una prueba específica del alias. |

### `memberships-and-invitations`

- **Fuente:** `HEAD:specs/contracts/app/contract.md:49-70,111-127`, archivos históricos 006/007/011.
- **Delta:** `openspec/changes/migrate-legacy-sdd-baseline/specs/memberships-and-invitations/spec.md`.

| ID | Requisito | Escenario | Código / configuración | Prueba / ejecución | Estado | Hallazgo / acción |
|---|---|---|---|---|---|---|
| R01-S01 | Roles por warehouse | Contribuidor usa operaciones de contenido | `backend/app/api/deps.py:50-73` y guards de contenido en cajas/artículos/intake. | `backend/tests/test_warehouse_roles.py:57-97`; `BE-76` PASS. | VALIDADO | Operaciones de contenido permitidas al contribuidor. |
| R01-S02 | Roles por warehouse | Contribuidor solicita administración | `backend/app/api/deps.py:76-96`; endpoints de miembros, settings, sync, transfer y borrado usan el guard. | `backend/tests/test_warehouse_roles.py:98-124`; `BE-76` PASS. | VALIDADO | Operaciones administrativas rechazadas. |
| R02-S01 | Invitaciones con rol explícito | Invitación con SMTP no disponible | `backend/app/api/v1/endpoints/warehouses.py:461-550` conserva estado y enlace manual. | `backend/tests/test_slice5_invites_activity.py:19-40`; `BE-76` PASS. | VALIDADO | Se verifica estado `not_configured` y reutilización segura. |
| R03-S01 | Aceptación segura de invitaciones | Invitado necesita iniciar sesión | `backend/app/api/v1/endpoints/warehouses.py:553-611`; `frontend/src/app/invites/accept-invite.component.ts:63-91`. | `backend/tests/test_slice5_invites_activity.py:19-44` PASS; `frontend/src/app/invites/accept-invite.component.spec.ts:39-57` PASS dentro de `FE-222` verifica aceptación, selección del warehouse invitado y navegación. | VALIDADO | Backend y flujo UI de aceptación con default preservado están cubiertos. |
| R03-S02 | Aceptación segura de invitaciones | Invitación caducada | `backend/app/api/v1/endpoints/warehouses.py:566-577`; `frontend/src/app/invites/accept-invite.component.ts:94-112`. | `frontend/src/app/invites/accept-invite.component.spec.ts:59-68` PASS dentro de `FE-222`; backend prueba expiración consciente en `backend/tests/test_slice5_invites_activity.py:132-152`. | VALIDADO | El rechazo de invitación caducada y su mensaje UI están cubiertos por pruebas ejecutadas. |
| R04-S01 | Modificación de roles con último Administrador protegido | Degradación del último Administrador | `backend/app/api/v1/endpoints/warehouses.py:346-405`. | `backend/tests/test_warehouse_roles.py:127-161`; `BE-76` PASS. | VALIDADO | Respuesta 409 y ausencia de cambio parcial cubiertas. |
| R05-S01 | Retirada de miembros por Administradores | Retirar a otro Administrador | `backend/app/api/v1/endpoints/warehouses.py:408-458`. | `backend/tests/test_warehouse_roles.py:195-266`; `BE-76` PASS. | VALIDADO | Se conserva la cuenta y se elimina solo la membresía afectada. |
| R05-S02 | Retirada de miembros por Administradores | Intento de autoeliminación | `backend/app/api/v1/endpoints/warehouses.py:416-420`. | `backend/tests/test_warehouse_roles.py:268-319`; `BE-76` PASS. | VALIDADO | Autoeliminación rechazada sin mutación. |
| R05-S03 | Retirada de miembros por Administradores | Objetivo no pertenece al warehouse | `backend/app/api/v1/endpoints/warehouses.py:422-435`. | `backend/tests/test_warehouse_roles.py:268-319`; `BE-76` PASS. | VALIDADO | Objetivo ausente devuelve 404 sin evento parcial. |
| R06-S01 | Consistencia y auditoría de retirada | Retirada confirmada | `backend/app/api/v1/endpoints/warehouses.py:437-450`; `frontend/src/app/members/members.component.ts:183-216`. | `backend/tests/test_warehouse_roles.py:229-266` PASS; `frontend/src/app/members/members.component.spec.ts:72-93` PASS dentro de `FE-222` verifica confirmación, DELETE y desaparición visual. | VALIDADO | Backend y UI de retirada confirmada están cubiertos. |
| R06-S02 | Consistencia y auditoría de retirada | Cancelación de retirada | `frontend/src/app/members/members.component.ts:188-203`. | `frontend/src/app/members/members.component.spec.ts:95-115` PASS dentro de `FE-222` verifica que no se envía la petición y la fila permanece. | VALIDADO | La cancelación UI está cubierta por una aserción ejecutada. |

### `offline-and-sync`

- **Fuente:** `HEAD:specs/contracts/app/contract.md:164-188`, archivo histórico 001.
- **Delta:** `openspec/changes/migrate-legacy-sdd-baseline/specs/offline-and-sync/spec.md`.

| ID | Requisito | Escenario | Código / configuración | Prueba / ejecución | Estado | Hallazgo / acción |
|---|---|---|---|---|---|---|
| R01-S01 | Online-first con cola offline limitada | Fallo de red al ajustar stock | `frontend/src/app/home/home.component.ts:1139-1183` aplica cambio optimista y encola; `frontend/src/app/services/sync.service.ts:88-112`. | No hay test frontend específico del fallo de red; la suite `FE-222` pasa, pero no aporta una aserción de este caso. | IMPLEMENTADO_SIN_TEST | Implementación presente; falta una prueba específica de la cola ante fallo de red. |
| R01-S02 | Online-first con cola offline limitada | Operación diferente de stock o favorito | `frontend/src/app/home/home.component.ts:1139-1183` solo encola favorito/stock; no encola move/delete. | No hay test frontend específico de la limitación; la suite `FE-222` pasa, pero no demuestra este rechazo/no-promesa. | IMPLEMENTADO_SIN_TEST | La limitación coincide con el contrato, pero falta una prueba ejecutada del caso. |
| R02-S01 | Sincronización iniciada manualmente | Red vuelve a estar disponible | `frontend/src/app/services/sync.service.ts:62-78,130-188` expone estado online y sync explícito; no dispara push automático en el evento online. | No hay test frontend específico del no-auto-sync; la suite `FE-222` pasa, pero no demuestra el comportamiento negativo. | IMPLEMENTADO_SIN_TEST | La implementación no muestra auto-sync, pero el escenario necesita una prueba específica. |
| R02-S02 | Sincronización iniciada manualmente | Administrador inicia sync | `frontend/src/app/services/sync.service.ts:130-188`; `backend/app/api/v1/endpoints/sync.py:478-626`. | `backend/tests/test_slice7_sync_conflicts.py:29-72` PASS; `frontend/src/app/settings/settings.component.spec.ts:131-150` y `frontend/src/app/services/sync.service.spec.ts:104-148` PASS dentro de `FE-222`. | VALIDADO | El flujo manual desde Settings y la secuencia push/pull del servicio están cubiertos por pruebas ejecutadas. |
| R03-S01 | Aplicación idempotente de comandos | Reenvío de un comando ya procesado | `backend/app/api/v1/endpoints/sync.py:443-473,506-509`; clave única en `backend/app/models/stock_movement.py`. | `backend/tests/test_slice7_sync_conflicts.py:124-158`; `BE-76` PASS. | VALIDADO | Reenvío no duplica el movimiento. |
| R04-S01 | Resolución limitada de conflictos | Conflicto requiere decisión | `backend/app/api/v1/endpoints/sync.py:629-735`; `frontend/src/app/conflicts/conflicts.component.ts:50-56` ofrece `keep_server` y `keep_client`. El change archivado `2026-12-11-remove-unsupported-sync-merge` retiró `merge` del enum de backend y del tipo del cliente. | El change archivado registra HTTP 422 sin efectos para `merge`, ausencia de `merge` en OpenAPI y regresión para ambas opciones válidas; 5 pruebas de conflictos pasan. Backend: 79 tests; frontend: 42 archivos/226 tests y build de producción correctos. | VALIDADO | `keep_server` y `keep_client` siguen siendo las únicas resoluciones admitidas; el escenario se mantiene validado con la evidencia del change archivado. |

### `pwa-and-mobile-ux`

- **Fuente:** `HEAD:specs/contracts/app/contract.md:85-91,204-210`, archivos históricos 004/008.
- **Delta:** `openspec/changes/migrate-legacy-sdd-baseline/specs/pwa-and-mobile-ux/spec.md`.

| ID | Requisito | Escenario | Código / configuración | Prueba / ejecución | Estado | Hallazgo / acción |
|---|---|---|---|---|---|---|
| R01-S01 | Indicadores de instalación y actualización PWA | Usuario abre perfil | `frontend/src/app/profile/profile.component.ts:85-109`; `frontend/src/app/services/pwa.service.ts:23-43,130-187`. | `frontend/src/app/profile/profile.component.spec.ts:26-37` y `frontend/src/app/services/pwa.service.spec.ts:35-73` PASS dentro de `FE-222`. | VALIDADO | El perfil muestra los indicadores y el servicio cubre instalación/actualización con aserciones ejecutadas. |
| R02-S01 | Diagnóstico avanzado limitado al Administrador | Contribuidor abre diagnóstico PWA | `frontend/src/app/profile/profile.component.ts:95-109` muestra diagnóstico solo con `isAdministrator()`. | `frontend/src/app/profile/profile.component.spec.ts:26-45` PASS dentro de `FE-222` verifica resumen y diagnóstico administrador, pero no usa una fixture explícita de Contribuidor. | IMPLEMENTADO_SIN_TEST | El control de rol está probado parcialmente; falta la aserción específica con rol Contribuidor. |
| R03-S01 | Preferencia de vista de artículos | Pantalla móvil | `frontend/src/app/home/home.component.ts:1075-1087,1388-1398`; plantilla `:203-261`. | `frontend/src/app/home/home.component.spec.ts:41-48` PASS dentro de `FE-222` verifica persistencia de la preferencia. | VALIDADO | La preferencia Cards/List está cubierta por una aserción UI ejecutada. |
| R04-S01 | Acciones de artículos accesibles en móvil | Desplazamiento dentro de tarjeta móvil | `frontend/src/app/items/item-card.component.ts:425-464` cancela tap tras movimiento de 12px. | `frontend/src/app/items/item-card.component.spec.ts:55-77` PASS dentro de `FE-222`. | VALIDADO | El gesto que cancela el tap tras desplazamiento está cubierto. |
| R04-S02 | Acciones de artículos accesibles en móvil | Acciones desde teclado | `frontend/src/app/items/item-card.component.ts:59-170,487-520` incluye controles y foco/teclado. | `frontend/src/app/items/item-card.component.spec.ts:79-98` PASS dentro de `FE-222` cubre controles accesibles y emisión única, pero no simula una pulsación de teclado real. | IMPLEMENTADO_SIN_TEST | La accesibilidad está comprobada parcialmente; falta una aserción de interacción de teclado. |
| R05-S01 | Versión de despliegue visible | Se consulta warehouses tras un despliegue | `frontend/src/app/warehouses/warehouses.component.ts:15,131-132,172` importa y renderiza `APP_VERSION` en el pie. | `warehouses.component.spec.ts:72-76`; `FUNC-02` PASS (10/10 tests), build con `APP_VERSION=1.2.3` y revisión visual en viewport 390×844. | VALIDADO | El pie muestra el identificador de bundle y respeta el espacio inferior en pantalla compacta; queda resuelta la ausencia de implementación. |

### `runtime-and-release`

- **Fuente:** `HEAD:specs/contracts/ops-platform/contract.md:9-101`, archivos históricos 003/004/005.
- **Delta:** `openspec/changes/migrate-legacy-sdd-baseline/specs/runtime-and-release/spec.md`.

| ID | Requisito | Escenario | Código / configuración | Prueba / ejecución | Estado | Hallazgo / acción |
|---|---|---|---|---|---|---|
| R01-S01 | Entorno local reproducible con Compose | Arranque de stack local | `docker-compose.yml:14-53` define postgres, migrate antes de backend y frontend. | `docker compose config -q` PASS con `.env`; no se arrancó el stack. | IMPLEMENTADO_SIN_TEST | La topología es verificable, pero falta smoke test de arranque. |
| R02-S01 | Datos de media persistentes | Reiniciar backend con media existente | `docker-compose.yml:40-51,71-74` usa volumen nombrado `media-data:/app/media`; backend monta el mismo destino. | Solo validación estática y `docker compose config -q`; no se hizo restart con media real. | IMPLEMENTADO_SIN_TEST | Persistencia declarada, no probada en ejecución. |
| R03-S01 | Readiness por comprobación explícita | Orquestador evalúa backend | `backend/app/main.py:48-50` expone `/health`; `backend/Dockerfile:23-46` no declara `HEALTHCHECK`; `deploy/k8s/backend.yaml:83-94` declara probes. | Revisión estática; no se ejecutó imagen/cluster. | IMPLEMENTADO_SIN_TEST | Contrato y configuración alineados, sin smoke test de runtime. |
| R04-S01 | Ejecución con privilegios limitados | Arranque en producción | `backend/Dockerfile:37-44` usa UID 10001; `frontend/Dockerfile:51-56` expone 8080; `deploy/k8s/backend.yaml:36-55` y `deploy/k8s/frontend.yaml:36-67` declaran non-root/puerto. | Revisión estática; no se construyeron/inspeccionaron imágenes productivas. | IMPLEMENTADO_SIN_TEST | Configuración presente, verificación de usuario efectivo pendiente. |
| R05-S01 | Release versionado de imágenes | Publicación de release | `.github/workflows/release-images.yml:61-99` publica tags de release/latest y artefacto `release-tag`. | No se ejecutó workflow de GitHub. | IMPLEMENTADO_SIN_TEST | Pipeline documentado, sin evidencia de una ejecución real. |
| R06-S01 | Versión de frontend incorporada en build | Frontend construido desde una release | `frontend/Dockerfile:36-46` inyecta el argumento; `frontend/scripts/write-app-version.mjs:1-9` lo escribe en el bundle; `.github/workflows/release-images.yml:74-89` pasa el tag. | `restore-warehouse-version-display` (FUNC-02): build con `APP_VERSION=1.2.3` y verificación de `Versión 1.2.3` en `/app/warehouses`; `FUNC-02` PASS (10/10 tests). | VALIDADO | Se comprueba la propagación de un valor de release al bundle y su renderizado. La ejecución/publicación real del workflow sigue pendiente en R05-S01 de `runtime-and-release`. |
| R07-S01 | Producción Kubernetes alineada con imágenes | Actualización de despliegue | `deploy/k8s/backend.yaml:45-47`, `frontend.yaml:45-46`, `migration-job.yaml:16-29`; `.github/workflows/bump-app.yml:77-105`. | Revisión estática; por decisión del propietario del proyecto, Kubernetes permanece sin cambios. No se aplicó a cluster ni se ejecutó pipeline. | IMPLEMENTADO_SIN_TEST | La configuración y actualización automática siguen presentes; no hay validación de despliegue y no se modificaron manifiestos ni despliegues por decisión del propietario. |
| R08-S01 | Manejo de configuración sensible | Faltan secretos requeridos por Compose | `docker-compose.yml:5-8,18-21` usa variables obligatorias sin valor por defecto. | `docker compose --env-file /dev/null config -q` falla explícitamente por `DATABASE_PASSWORD`, `JWT_SECRET`, `SECRET_ENCRYPTION_KEY`; `docker compose config -q` PASS con `.env`. | VALIDADO | El guard de configuración sensible funciona. Riesgo separado: `deploy/k8s/secret.yaml:9-12` contiene placeholders versionados y requiere decisión operativa. |

### `search-and-qr`

- **Fuente:** `HEAD:specs/contracts/app/contract.md:85-100,176-188`, archivo histórico 001.
- **Delta:** `openspec/changes/migrate-legacy-sdd-baseline/specs/search-and-qr/spec.md`.

| ID | Requisito | Escenario | Código / configuración | Prueba / ejecución | Estado | Hallazgo / acción |
|---|---|---|---|---|---|---|
| R01-S01 | Búsqueda y filtros de artículos | Búsqueda en Home | `frontend/src/app/home/home.component.ts:971-990` aplica `debounceTime(300)`; `backend/app/api/v1/endpoints/items.py:212-296` implementa consulta. | No hay test frontend específico del debounce; la suite `FE-222` pasa, pero no aporta una aserción de temporización. | IMPLEMENTADO_SIN_TEST | Implementación presente sin validación específica del debounce. |
| R01-S02 | Búsqueda y filtros de artículos | Filtrar artículos sin stock | `frontend/src/app/services/item.service.ts:54-85`; `backend/app/api/v1/endpoints/items.py:212-296`. | `frontend/src/app/services/item.service.spec.ts:20-31` PASS dentro de `FE-222` verifica el parámetro `stock_zero`; no hay test backend específico del parámetro. | IMPLEMENTADO_SIN_TEST | El contrato HTTP frontend está probado, pero falta una prueba backend/end-to-end del filtro. |
| R02-S01 | Nube de etiquetas | Consultar nube de tags | `backend/app/api/v1/endpoints/tags.py:27-47` cuenta y ordena tags. | `backend/tests/test_slice3_search_tags.py:100-105` PASS dentro de `BE-76`, pero solo demuestra un conteo simple, no el orden ponderado con múltiples frecuencias. | IMPLEMENTADO_SIN_TEST | Falta prueba que diferencie explícitamente pesos y orden. |
| R03-S01 | Identificación de cajas por QR | Lectura QR no disponible | `frontend/src/app/scan/scan.component.ts:125-170,189-224` ofrece entrada manual y mensajes 403/404/409. | `frontend/src/app/scan/scan.component.spec.ts:43-83` PASS dentro de `FE-222` cubre entrada manual, error 404 y ausencia de `BarcodeDetector`. | VALIDADO | El fallback manual y el mensaje de lector no disponible están cubiertos por pruebas ejecutadas. |
| R03-S02 | Identificación de cajas por QR | Código corto ambiguo | `backend/app/api/v1/endpoints/boxes.py:94-165` resuelve y devuelve conflicto si hay ambigüedad. | `backend/tests/test_slice4_qr_scan.py:88-117`; `BE-76` PASS. | VALIDADO | 409 por código ambiguo cubierto. |
| R04-S01 | Continuidad de deep links de QR | Enlace profundo sin autenticar | `frontend/src/app/core/auth.guard.ts:6-15`; `frontend/src/app/auth/login.component.ts:97-125` preserva `redirect`; ruta QR en `frontend/src/app/routes.ts:51-52`. | `frontend/src/app/auth/login.component.spec.ts:52-65` PASS dentro de `FE-222` prueba redirect genérico; no hay prueba QR específica. | IMPLEMENTADO_SIN_TEST | Preservación de redirect implementada, pero falta evidencia específica del deep link QR. |

### `warehouse-lifecycle`

- **Fuente:** `HEAD:specs/contracts/app/contract.md:49-83,131-137`, archivos históricos 002/008.
- **Delta:** `openspec/changes/migrate-legacy-sdd-baseline/specs/warehouse-lifecycle/spec.md`.

| ID | Requisito | Escenario | Código / configuración | Prueba / ejecución | Estado | Hallazgo / acción |
|---|---|---|---|---|---|---|
| R01-S01 | Selección activa separada del predeterminado | Cambio del warehouse activo | `frontend/src/app/services/warehouse.service.ts:64-80,155-169`; `frontend/src/app/warehouses/warehouses.component.ts:196-230`; `backend/app/api/v1/endpoints/auth.py:324-349`. | `frontend/src/app/warehouses/warehouses.component.spec.ts:74-80` y `frontend/src/app/core/warehouse.guard.spec.ts:104-114` PASS dentro de `FE-222`; `backend/tests/test_warehouse_navigation_profile.py:51-85` PASS dentro de `BE-76`. | VALIDADO | La selección activa/navegación y la resolución de entrada están cubiertas sin cambiar el default por una apertura normal. |
| R02-S01 | Resolución segura del predeterminado | Predeterminado deja de ser accesible | `frontend/src/app/core/warehouse.guard.ts:50-71` ordena por fecha de membresía e ID, persiste fallback y notifica. | `frontend/src/app/core/warehouse.guard.spec.ts:116-127` PASS dentro de `FE-222`. | VALIDADO | El fallback al miembro más antiguo, su persistencia y el aviso están cubiertos. |
| R02-S02 | Resolución segura del predeterminado | Usuario sin membresías | `frontend/src/app/core/warehouse.guard.ts:45-48` redirige a `/app/warehouses`. | `frontend/src/app/core/warehouse.guard.spec.ts:129-135` PASS dentro de `FE-222`. | VALIDADO | La redirección de un usuario sin membresías está cubierta. |
| R03-S01 | Creación de warehouse con autorización | Primera creación | `backend/app/api/v1/endpoints/warehouses.py:179-225` asigna admin, default y caja de entrada. | `backend/tests/test_auth_warehouses.py:12-49` y `backend/tests/test_warehouse_navigation_profile.py:51-60`; `BE-76` PASS. | VALIDADO | Primera creación y selección inicial cubiertas. |
| R03-S02 | Creación de warehouse con autorización | Usuario exclusivamente Contribuidor intenta crear | `backend/app/api/v1/endpoints/warehouses.py:191-200` bloquea si todas las membresías son contributor. | `backend/tests/test_warehouse_navigation_profile.py:88-106`; `BE-76` PASS. | VALIDADO | 403 y ausencia de creación parcial cubiertos. |
| R04-S01 | Borrado protegido de warehouses | Borrado con confirmación válida | `backend/app/services/warehouse_delete.py:34-132`; `frontend/src/app/warehouses/warehouses.component.ts:234-275`. | `backend/tests/test_delete_warehouse.py:65-190,208-235`; `BE-76` PASS. `frontend/src/app/warehouses/warehouse-delete-dialog.component.spec.ts:18-40` y `warehouses.component.spec.ts:167-193` PASS dentro de `FE-222`. | VALIDADO | Confirmación exacta, eliminación atómica/idempotencia, invalidación backend y flujo UI están cubiertos. |
| R04-S02 | Borrado protegido de warehouses | Borrado por Contribuidor | `backend/app/services/warehouse_delete.py:44-57` rechaza rol contributor. | `backend/tests/test_delete_warehouse.py:192-211`; `BE-76` PASS. | VALIDADO | 403 cubierto. |
| R04-S03 | Borrado protegido de warehouses | Lote de intake procesándose | `backend/app/services/warehouse_delete.py:65-77` devuelve conflicto si hay batch processing. | `backend/tests/test_delete_warehouse.py:238-262`; `BE-76` PASS. | VALIDADO | 409 y conservación cubiertos. |
| R04-S04 | Borrado protegido de warehouses | Fallo al borrar archivos asociados | `backend/app/services/warehouse_delete.py:107-132` revierte ante `OSError`. | `backend/tests/test_delete_warehouse.py:155-169`; `BE-76` PASS. | VALIDADO | Error y warehouse intacto cubiertos. |
| R05-S01 | Visibilidad de resumen del warehouse | Contribuidor consulta resumen | `backend/app/api/v1/endpoints/warehouses.py:90-176` calcula agregados y solo incluye emails para administrador. | `backend/tests/test_warehouse_navigation_profile.py:109-205`; `BE-76` PASS. | VALIDADO | Resumen, roles y no exposición de emails a contribuidor cubiertos. |

## Revisión de los 24 escenarios `IMPLEMENTADO_SIN_TEST` del snapshot previo

Se revisaron los 24 casos que aparecían sin validación en la matriz anterior. Solo R06-S01 de `runtime-and-release` pasó a `VALIDADO` por la evidencia FUNC-02; los otros 23 conservan su estado hasta tener una prueba dirigida. Las 23 filas siguientes son backlog de prueba directa; no se exigen para cerrar la migración metodológica.

| Capacidad / ID | Riesgo residual | Prueba mínima necesaria |
|---|---|---|
| `admin-settings-and-activity` R01-S01 | Autorización de importación sin verificación aislada para Contribuidor. | Llamar import como Contribuidor y comprobar 403 y ausencia de cambios parciales. |
| `admin-settings-and-activity` R02-S01 | La lectura de actividad como miembro no administrador no se demuestra. | Llamar actividad con rol Contribuidor y comprobar acceso permitido y campos acordes al rol. |
| `ai-and-intake` R02-S01 | La cascada completa podría terminar sin el fallback esperado. | Simular fallo de cada proveedor en una sola prueba de servicio y comprobar resultado heurístico seguro y estable. |
| `ai-and-intake` R03-S01 | La presentación UI no demuestra el ciclo de estados del procesamiento del lote. | Prueba de componente con cambios de estado de procesamiento a resultado/error y actualización visible sin duplicar candidatos. |
| `boxes-and-items` R02-S01 | La navegación de caja anidada puede perder contexto aunque API y detalle básico pasen. | Prueba de componente que abra una caja hija y afirme breadcrumb, padre y destino de retorno. |
| `identity-and-profile` R03-S01 | El perfil quizá dependa del estado default de warehouse. | Abrir Perfil sin warehouse seleccionado y comprobar que carga/edita el perfil sin guard de warehouse. |
| `identity-and-profile` R04-S01 | La configuración estática no prueba el resultado del guard. | Navegar a `/` sin sesión en router de prueba y afirmar destino de login. |
| `identity-and-profile` R04-S02 | El alias legado puede resolver de forma incorrecta al pasar por el router. | Navegar a `/warehouses` y afirmar redirect final a `/app/warehouses`. |
| `offline-and-sync` R01-S01 | Pérdida o duplicación de cambios ante corte de red. | Simular fallo de ajuste, verificar cola/persistencia y reintentar una sola vez sin duplicar movimiento. |
| `offline-and-sync` R01-S02 | Operaciones no admitidas podrían quedar en una cola que no sabe reproducirlas. | Para mover/borrar en offline, comprobar que no se encolan silenciosamente y que se informa el límite. |
| `offline-and-sync` R02-S01 | El evento `online` podría enviar datos sin acción explícita. | Disparar `online`, espiar push y comprobar que no ocurre hasta invocar sync manual. |
| `pwa-and-mobile-ux` R02-S01 | La restricción del diagnóstico para Contribuidor no tiene fixture de ese rol. | Renderizar como Contribuidor y afirmar que el diagnóstico no aparece ni consulta datos privilegiados. |
| `pwa-and-mobile-ux` R04-S02 | El control accesible quizá no ejecute la acción por teclado. | Enviar Enter y Space al control enfocado y comprobar una sola emisión por activación. |
| `runtime-and-release` R01-S01 | La configuración no demuestra que los servicios arranquen en el orden previsto. | Smoke test de Compose desde estado limpio; comprobar migración, health y disponibilidad de backend/frontend. |
| `runtime-and-release` R02-S01 | El volumen podría no conservar media a través de un restart real. | Subir media, reiniciar backend y comprobar que el archivo sigue disponible y legible. |
| `runtime-and-release` R03-S01 | Probes declaradas podrían no funcionar contra el contenedor en ejecución. | Ejecutar imagen/stack y comprobar `/health` junto a la readiness/liveness usada por el orquestador. |
| `runtime-and-release` R04-S01 | La configuración non-root podría diferir del usuario efectivo de la imagen. | Inspeccionar/ejecutar imágenes backend y frontend y comprobar UID efectivo y puerto expuesto. |
| `runtime-and-release` R05-S01 | No se verifica publicación de ambas imágenes, tags y artefacto de release. | Ejecución controlada del workflow de release y comprobación de tags y `release-tag`; requiere entorno de CI autorizado. |
| `runtime-and-release` R07-S01 | Manifiestos no prueban una actualización Kubernetes real ni el job migratorio. | Aplicar en cluster de prueba y comprobar imagen nueva, job migratorio, readiness e ingress. |
| `search-and-qr` R01-S01 | El debounce y su temporización no están afirmados. | Prueba con reloj falso que compruebe que una secuencia de entradas produce una consulta tras 300 ms, no una por tecla. |
| `search-and-qr` R01-S02 | El test del cliente no prueba el filtro de stock del endpoint. | Prueba API con artículos con y sin stock y `stock_zero`, afirmando el conjunto filtrado. |
| `search-and-qr` R02-S01 | Un conteo simple no acredita orden por frecuencia. | Prueba API con varias frecuencias distintas y afirmación del orden ponderado. |
| `search-and-qr` R04-S01 | Redirect genérico no demuestra conservación del deep link QR ni evita perder contexto. | Iniciar sesión desde deep link QR no autenticado y comprobar que tras autenticar vuelve al destino/código QR correcto. |

## Cierre de la auditoría

- **Fecha y checkout auditado:** 2026-12-11; HEAD `452c84d`. La matriz parte del snapshot `a8b22dd213b6c9c2ed06a192367d3c48835ec0df` y reconcilia evidencia posterior de los changes archivados.
- **OpenSpec:** CLI 2.3.0; `openspec validate --all --strict` PASS (5/5 elementos: `spec/ai-and-intake`, `change/migrate-legacy-sdd-baseline`, `spec/offline-and-sync`, `spec/pr-quality-gates`, `spec/runtime-and-release`).
- **Pruebas efectivamente ejecutadas:** evidencia histórica backend `76 passed, 3 warnings`, frontend `42/42` ficheros y `222/222` tests, build frontend y comprobaciones Compose; después de ese snapshot se documentan los tests dirigidos FUNC-01 (18/18) y FUNC-02 (10/10), build versionado y revisión visual compacta. No se volvió a ejecutar aquí la suite completa backend/frontend. No existe `Makefile`, por lo que `make check` no es aplicable.
- **Instrucciones y contratos revisados:** se conserva la trazabilidad a `HEAD:AGENTS.md`, artefactos SDD legacy, `.github/workflows/release-images.yml`, `.github/workflows/bump-app.yml` y contratos legacy. No se modificaron código ni specs.
- **Tareas de la Fase 2:** 2.10 está completada: `merge` se retiró mediante el change archivado `2026-12-11-remove-unsupported-sync-merge`, y Kubernetes permanece sin cambios por decisión del propietario del proyecto. Los placeholders de secretos siguen siendo un riesgo pendiente de revisión; no se han validado como seguros. 2.11 queda reconciliada y documentada en esta matriz. La revisión humana, verificación de CI, gobernanza y archivado siguen abiertos.

## Discrepancias, riesgos y decisiones pendientes

1. **Cobertura pendiente:** 23 escenarios siguen `IMPLEMENTADO_SIN_TEST`; la tabla anterior detalla la brecha y la prueba mínima requerida. Los resultados globales FE-222/BE-76 son históricos y no se usan para inferir cobertura de esos casos.
2. **Autorización y seguridad:** importación como Contribuidor, actividad para Contribuidor y ocultación del diagnóstico PWA para Contribuidor carecen de prueba exacta. La matriz no registra un bypass observado; el riesgo es que la restricción no está demostrada por tests específicos.
3. **Runtime y release:** `runtime-and-release` R01-S01, R02-S01, R03-S01, R04-S01, R05-S01 y R07-S01 siguen `IMPLEMENTADO_SIN_TEST`. No se han ejecutado arranque/restart Compose, verificación de usuario efectivo en imágenes, workflow de publicación ni aplicación a Kubernetes. R06-S01 sí se valida con el build versionado y renderizado de FUNC-02.
4. **Secretos Kubernetes:** `deploy/k8s/secret.yaml:9-12` contiene placeholders versionados, no valores que esta auditoría identifique como credenciales reales. Este riesgo técnico sigue sin resolverse y falta acordar la gestión operativa antes de un despliegue productivo; mantener Kubernetes sin cambios no valida la seguridad de los placeholders.
5. **Compatibilidad de sync:** el change archivado `2026-12-11-remove-unsupported-sync-merge` retiró `merge` del enum de backend y del tipo del cliente; la API responde HTTP 422 sin efectos para esa opción. `keep_server` y `keep_client` permanecen como resoluciones válidas.
6. **CI y aprobación:** sigue pendiente verificar que CI conserva pruebas, build, cobertura y seguridad/autorización, además de revisión humana del baseline. Strict valida estructura OpenSpec y no sustituye esas comprobaciones.

### Criterio de cierre propuesto para revisión humana

La reconciliación documental de 2.11 está completa y 2.10 está documentada como completada. El change sigue abierto por el riesgo pendiente de los placeholders de secretos, la verificación runtime/CI y la revisión humana; no se propone sincronizar ni archivar en esta fase.
