# Matriz de verificación del baseline OpenSpec

> Estado: **AUDITADA** contra el commit `a8b22dd213b6c9c2ed06a192367d3c48835ec0df` (`2026-08-25`), con reevaluación de evidencia frontend el `2026-12-09` tras `restore-frontend-test-harness`. Esta matriz no modifica requisitos ni lógica de producto.

## Alcance y reglas de auditoría

- Se revisaron las 10 capacidades, 52 requisitos y 73 escenarios de este change.
- Las referencias a contratos que aparecen como `HEAD:specs/...` se consultaron con `git show` porque el estado de trabajo contiene su eliminación staged como parte de la migración. No se modificaron esos contratos.
- `VALIDADO` exige una prueba ejecutada con resultado satisfactorio o una comprobación directa de configuración que cubra el escenario. `IMPLEMENTADO_SIN_TEST` significa que existe evidencia de código/configuración, pero no una prueba ejecutada fiable para el escenario completo.
- `DIVERGENTE` indica contradicción observable entre implementación, prueba y contrato/spec. `NO_IMPLEMENTADO` indica que no se encontró la implementación esperada. `NO_CONCLUYENTE` se reserva para evidencia insuficiente o contradictoria; no se ha usado en esta matriz.
- `OBSOLETO` no se asigna automáticamente. Las posibles obsolescencias se marcan como propuesta pendiente de aprobación humana.
- `BE-76` abrevia la ejecución completa del backend: `76 passed, 3 warnings`.
- `FE-222` significa que `frontend` ejecutó `npm run test -- --configuration=ci` con 42/42 archivos y 222/222 tests satisfactorios después del arreglo del harness. Solo se usa para filas cuya prueba referenciada realmente cubre el escenario; la suite completa por sí sola no convierte evidencia estática o cobertura parcial en `VALIDADO`.
- No se ha inventado evidencia negativa: cuando la conclusión es ausencia de una pieza, se indican los archivos inspeccionados y la búsqueda/configuración que la sustenta.

## Estado general

| Métrica | Resultado |
|---|---:|
| Capacidades | 10 |
| Requisitos | 52 |
| Escenarios | 73 |
| VALIDADO | **47 / 73** |
| IMPLEMENTADO_SIN_TEST | **24 / 73** |
| DIVERGENTE | **1 / 73** |
| NO_IMPLEMENTADO | **1 / 73** |
| NO_CONCLUYENTE | **0 / 73** |

### Cobertura por capacidad

| Capacidad | Req. | Esc. | VALIDADO | IMPLEMENTADO_SIN_TEST | DIVERGENTE | NO_IMPLEMENTADO |
|---|---:|---:|---:|---:|---:|---:|
| `admin-settings-and-activity` | 6 | 6 | 4 | 2 | 0 | 0 |
| `ai-and-intake` | 5 | 7 | 4 | 2 | 1 | 0 |
| `boxes-and-items` | 5 | 7 | 6 | 1 | 0 | 0 |
| `identity-and-profile` | 4 | 6 | 3 | 3 | 0 | 0 |
| `memberships-and-invitations` | 6 | 11 | 11 | 0 | 0 | 0 |
| `offline-and-sync` | 4 | 6 | 3 | 3 | 0 | 0 |
| `pwa-and-mobile-ux` | 5 | 6 | 3 | 2 | 0 | 1 |
| `runtime-and-release` | 8 | 8 | 1 | 7 | 0 | 0 |
| `search-and-qr` | 4 | 6 | 2 | 4 | 0 | 0 |
| `warehouse-lifecycle` | 5 | 10 | 10 | 0 | 0 | 0 |
| **Total** | **52** | **73** | **47** | **24** | **1** | **1** |

## Resultados de pruebas y comprobaciones

| Comprobación | Resultado observado | Interpretación |
|---|---|---|
| `openspec validate --all --strict` | **PASS**, 2/2 elementos (`change/migrate-legacy-sdd-baseline`, `config/lifecycle`) | La estructura OpenSpec es válida; no demuestra comportamiento de producto. |
| `UV_CACHE_DIR=/private/tmp/my-warehouse-uv-cache uv run pytest` | **PASS: 76 passed, 3 warnings** | Suite backend ejecutada completa. Las advertencias son de compatibilidad/deprecación, no fallos de tests. |
| `frontend` `npm run test -- --configuration=ci` | **PASS: 42/42 ficheros, 222/222 tests** | Las aserciones reales se ejecutaron después del fallback condicional de `localStorage`; no aparecieron fallos funcionales. Persisten solo warnings de entorno y errores simulados esperados en pruebas. |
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
| R04-S01 | Identificar caja destino del lote | Nombre de caja no disponible | `backend/app/api/v1/endpoints/intake.py:158-175` permite `target_box_name` nulo, pero `frontend/src/app/items/intake-batches.component.ts:288-290` muestra `Lote ${batch.id.slice(0, 8)}`. | `frontend/src/app/items/intake-batches.component.spec.ts:127-133` PASS dentro de `FE-222` y afirma explícitamente el prefijo del ID; contrato `HEAD:specs/contracts/app/contract.md:102-105` no autoriza el ID técnico. | DIVERGENTE | La implementación/test contradicen el escenario. Propuesta: etiqueta neutral localizada o mantener el lote sin nombre; requiere decisión humana antes de tocar spec/código. |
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
| R04-S01 | Resolución limitada de conflictos | Conflicto requiere decisión | `backend/app/api/v1/endpoints/sync.py:629-735`; `frontend/src/app/conflicts/conflicts.component.ts:50-56` solo ofrece keep-server/keep-client. `merge` existe en `backend/app/schemas/sync.py:21-25` y en la firma de `frontend/src/app/services/sync.service.ts:191-207`, pero no en UI. | `backend/tests/test_slice7_sync_conflicts.py:84-121` PASS; `frontend/src/app/conflicts/conflicts.component.spec.ts:55-71` y `frontend/src/app/services/sync.service.spec.ts:79-102` PASS dentro de `FE-222`. | VALIDADO | La UI y el servicio ejecutados cubren la decisión keep-server; la compatibilidad API `merge` sigue documentada como decisión pendiente, sin afirmar soporte UI. |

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
| R05-S01 | Versión de despliegue visible | Se consulta warehouses tras un despliegue | `frontend/src/app/core/app-version.ts:1-2` solo expone la constante; `frontend/src/app/warehouses/warehouses.component.ts:36-129` no renderiza footer ni versión. La búsqueda de `APP_VERSION` en frontend solo encontró la constante y `PwaService`/Profile. | No hay test de footer; `FE-222` no cambia la ausencia de implementación. El contrato `HEAD:specs/contracts/app/contract.md:204-210` y el histórico 004 lo daban por existente. | NO_IMPLEMENTADO | Discrepancia legacy/archive vs UI actual. Posible propuesta de `OBSOLETO` pendiente de aprobación; alternativa: implementar footer en un change separado. |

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
| R06-S01 | Versión de frontend incorporada en build | Frontend construido desde una release | `frontend/Dockerfile:36-46`; `frontend/scripts/write-app-version.mjs:1-9`; workflow `release-images.yml:74-89` pasa `APP_VERSION`. | `npm run build` PASS con build local; no se ejecutó un build con tag de release. | IMPLEMENTADO_SIN_TEST | Build local demuestra compilación, no el valor de release ni su renderizado UI. |
| R07-S01 | Producción Kubernetes alineada con imágenes | Actualización de despliegue | `deploy/k8s/backend.yaml:45-47`, `frontend.yaml:45-46`, `migration-job.yaml:16-29`; `.github/workflows/bump-app.yml:77-105`. | Revisión estática; no se aplicó a cluster ni se ejecutó pipeline. | IMPLEMENTADO_SIN_TEST | Manifiestos y actualización automática presentes, sin validación de despliegue. |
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

## Cierre de la auditoría

- **Fecha y commit auditado:** 2026-12-09; `a8b22dd213b6c9c2ed06a192367d3c48835ec0df`.
- **OpenSpec:** `openspec --version` devuelve 2.3.0; `openspec validate --all --strict` PASS (3/3).
- **Pruebas efectivamente ejecutadas:** backend `76 passed, 3 warnings`; frontend `42/42` ficheros y `222/222` tests PASS tras reparar el harness; no aparecieron fallos funcionales posteriores; build frontend PASS; Compose config PASS con `.env` y fallo esperado sin secretos; no existe `Makefile`, por lo que `make check` no es aplicable.
- **Instrucciones revisadas:** `HEAD:AGENTS.md`; `HEAD:.specify/memory/constitution.md`; `HEAD:.specify/memory/agent-gates.md`; reglas `.cursor` presentes en HEAD; CI `.github/workflows/release-images.yml` y `.github/workflows/bump-app.yml`; no se modificó gobernanza. El `AGENTS.md` del checkout actual está afectado por cambios staged de la migración, por eso se revisó el commit auditado.
- **Contratos revisados:** `HEAD:specs/contracts/app/contract.md` y `HEAD:specs/contracts/ops-platform/contract.md`; no se modificaron contratos, especificaciones heredadas ni deltas.
- **Tareas de la Fase 2:** se marcaron en `tasks.md` únicamente la inspección/auditoría de capacidades, la verificación de cambios posteriores, `openspec validate` y la ejecución/registro de comprobaciones. Gobernanza, gates nuevos, revisión humana y archivado permanecen abiertos.

## Discrepancias, riesgos y decisiones pendientes

1. **AI/intake R04-S01 — divergencia funcional:** la UI convierte la ausencia de nombre en un prefijo del ID técnico (`intake-batches.component.ts:288-290`), mientras el contrato/spec exige no inventar un nombre técnico. Decidir entre etiqueta neutral localizada, ausencia de etiqueta o modificación documentada del contrato; no corregido en esta auditoría.
2. **PWA R05-S01 — implementación ausente:** el contrato y el histórico 004 describen una versión visible en `/app/warehouses`, pero `warehouses.component.ts` no la renderiza. Decidir si se implementa en un change posterior o si se propone `OBSOLETO`; la segunda opción queda expresamente pendiente de aprobación humana.
3. **Frontend test runner:** `restore-frontend-test-harness` deja la suite `FE-222` ejecutable con aserciones reales. Solo se pasaron a `VALIDADO` los escenarios con cobertura directa; las filas sin aserción específica permanecen `IMPLEMENTADO_SIN_TEST`.
4. **Sync `merge`:** el API/schema aceptan `merge`, pero la UI solo ofrece `keep_server` y `keep_client`, coherente con el contrato legacy. Decidir si `merge` debe eliminarse del contrato de API o documentarse como compatibilidad no expuesta.
5. **Secretos Kubernetes:** `deploy/k8s/secret.yaml:9-12` contiene placeholders versionados. Aunque Compose exige variables, la estrategia de secretos del manifiesto productivo necesita revisión operativa y no debe tratarse como secreto real.
6. **Runtime:** no se ejecutaron arranque/restart de Compose, inspección de usuarios efectivos, workflow de release ni despliegue Kubernetes. Los siete escenarios correspondientes quedan `IMPLEMENTADO_SIN_TEST`, no `VALIDADO`.

### Criterio de cierre propuesto para revisión humana

El change no debe archivarse mientras permanezcan la divergencia AI/intake, el escenario PWA sin implementación y las decisiones sobre `merge`/footer sin resolución. La suite frontend ya tiene un runner fiable; no se propone sincronizar ni archivar en esta fase.
