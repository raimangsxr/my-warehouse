# Design

## Context

Las cajas y artículos llevan `warehouse_id` y lo comparten numerosas tablas: actividad, cambios de sync, lotes y borradores de intake (`intake_batches.target_box_id`), cajas físicas de medicamento y sus entregas de aviso, movimientos de stock, favoritos, tombstones, conflictos, comandos procesados y planes de reorganización. `qr_token` tiene una restricción de unicidad global; `short_code` se genera comprobando colisiones, pero no tiene restricción única en la base y su resolvedor ya responde 409 si hay varias cajas accesibles con el mismo código. Ambos se resuelven sin almacén (`/scan/:qrToken`, `_resolve_box_by_qr_token`), con 403 si no hay membresía. Las fotos privadas se sirven en `/private-media/{warehouse_id}/…` y su `photo_url` incluye el almacén; el endpoint actual solo comprueba pertenencia al warehouse de la URL, no al artículo dueño de la foto. Solo puede haber un plan de reorganización activo por almacén.

## Inventario verificado antes de modificar datos

Se cotejaron los 26 modelos/tablas existentes antes del cambio y los routers incluidos en `backend/app/api/v1/api.py`. El change añade `box_transfers`, `transferred_entity_markers` y `private_media_uploads`; la tabla siguiente cubre las 29 tablas finales y las rutas de escritura de cajas, artículos, medicamentos, intake, reorganización, sync, importación y almacenes.

| Tabla | Referencia y tratamiento en el traslado |
| --- | --- |
| `boxes` | `warehouse_id` y parentesco propio; mover cada caja del subárbol conservando IDs y parentesco interno, y dejar la raíz sin padre. |
| `box_transfers` | Estado persistente, contadores, error e inventario de medios del traslado; trabajos activos se reanudan al iniciar FastAPI y la limpieza final se retoma tras un error. |
| `items` | `warehouse_id` y `box_id`; mover artículos activos y en papelera. |
| `activity_events` | `warehouse_id` y `entity_type/entity_id` sin FK; mover eventos de las cajas y artículos y dejar en origen únicamente el evento mínimo del traslado. |
| `change_log` | Diario por almacén usado por sync; conservar el historial/cursor del origen y publicar allí bajas `transferred_out` y en destino altas normales. |
| `stock_movements` | `warehouse_id` y `item_id`; mover el historial de movimientos de los artículos. |
| `stock_set_commands` | `warehouse_id` e `item_id`; mover las claves de idempotencia junto con su artículo. |
| `medication_boxes` | `warehouse_id` e `item_id`; mover todas las cajas físicas, incluidas las retiradas, y preservar su auditoría. |
| `item_favorites` | `user_id` e `item_id`, sin `warehouse_id`; conservar para miembros actuales del destino y eliminar para los demás usuarios. |
| `item_tombstones` | Clave `(warehouse_id, item_id)`; reubicar en destino los marcadores de IDs trasladados, sin dejar marcador del mismo elemento en origen. |
| `sync_conflicts` | `warehouse_id`, tipo/ID de entidad y payload del cliente; los conflictos del subárbol deben resolverse como solo descartables y una resolución `keep_client` debe fallar sin cerrar el conflicto. |
| `processed_commands` | Diario de idempotencia por almacén/usuario/dispositivo; no guarda tipo ni ID de entidad. Mantenerlo en origen para que un replay de un comando ya aceptado siga siendo idempotente. |
| `private_media_uploads` | Concede al usuario que acaba de subir una foto acceso temporal a su vista previa hasta que un artículo la referencia; consumir esa concesión al adjuntar la foto. |
| `transferred_entity_markers` | Marcador interno mínimo por caja o artículo ya trasladado; no contiene destino y solo sirve para conflictos tardíos de sync en origen. |
| `intake_batches` | `warehouse_id` y `target_box_id`; listar lotes dirigidos al subárbol en revisión y eliminarlos solo en el commit exitoso. |
| `intake_drafts` | `warehouse_id`, `batch_id`, foto temporal y posible `created_item_id`; borrar con sus lotes afectados al confirmar y limpiar sus ficheros después del commit. |
| `intake_draft_medication_boxes` | `warehouse_id` y `draft_id`; borrar junto con los borradores del lote afectado. |
| `reorganization_plans` | `warehouse_id`, `source_box_id` y `destination_box_id`; un plan activo que toque el subárbol bloquea el traslado; conservar los planes cerrados como historia en origen. |
| `reorganization_steps` | `item_id`, caja de origen/destino y plan, sin FK a caja/artículo; comprobar sus referencias al decidir si un plan activo afecta al subárbol y conservar pasos históricos cerrados en origen. |
| `medication_expiry_deliveries` | Solo `warehouse_id`, destinatario y periodo, sin referencia a artículo/caja; sigue perteneciendo al almacén de origen. |
| `warehouses` | Contenedores independientes de origen y destino; no se fusionan ni se trasladan. |
| `memberships` | Roles independientes de ambos almacenes; se revalidan al confirmar y ejecutar. |
| `warehouse_invites` | Invitaciones dirigidas a un almacén, no a una caja; no se trasladan. |
| `users` | Datos personales y almacén predeterminado; no se trasladan ni se cambian. |
| `smtp_settings`, `llm_settings`, `medication_expiry_settings` | Configuración por almacén; permanece en cada almacén. |
| `refresh_tokens`, `password_reset_tokens` | Credenciales de usuario, sin referencia a caja/artículo; no se trasladan. |

Las fotos privadas se originan en `/media/{warehouse_id}/{uuid}` mediante `/photos/upload`; intake conserva temporalmente `/media/{warehouse_id}/intake/{batch_id}/{uuid}` y copia al confirmar borradores a `/media/{warehouse_id}/items/{uuid}`. No se encontró una generación de miniaturas o variantes. Las referencias compartidas relevantes son `Item.photo_url` e `IntakeDraft.photo_url`; las rutas pueden ser relativas o absolutas y se comparan tras normalizar y resolver su fichero. `private_media` acepta subrutas seguras bajo el almacén. El cliente también admite `photo_url` externo, por lo que solo las rutas locales privadas se copian al destino; las URL externas se conservan literalmente y el worker no las descarga.

Este change añade `box_transfers` como registro persistente del trabajo: almacenes de origen/destino, caja raíz, solicitante, hash de `Idempotency-Key`, huella de revisión, estado, progreso separado de cajas/artículos/fotos y error. Los contadores y estados tienen restricciones en PostgreSQL. `transferred_entity_markers` guarda solo `(warehouse_id de origen, tipo, ID, nombre y fecha)`; no contiene el almacén de destino ni se exporta por API. El marcador permite identificar una orden offline tardía sin consultar datos que ya están en destino.

Rutas comprobadas que pueden leer o escribir ese estado:

| Área | Rutas existentes relevantes |
| --- | --- |
| Cajas y QR | `/warehouses/{warehouse_id}/boxes` (GET tree/detalle/items; POST; PATCH; POST move/restore; DELETE) y `/boxes/by-qr/{qr_token}`, `/boxes/resolve/{identifier}`. |
| Artículos y stock | `/warehouses/{warehouse_id}/items` (GET/POST, PATCH/DELETE, purge/restore, favorite, stock set/adjust y batch), además de lectura de detalle y borrador de foto. |
| Medicamentos | `/warehouses/{warehouse_id}/items/{item_id}/medication-boxes` (GET/POST/PATCH/remove). |
| Intake | `/warehouses/{warehouse_id}/intake/batches` (crear, listar, iniciar, confirmar y borrar), subida de fotos y actualización/reproceso/borrado de borradores. |
| Reorganización | `/warehouses/{warehouse_id}/reorganization` (crear planes, cambiar pasos, confirmar, deshacer, cerrar/cancelar; lecturas de plan, estado y sugerencias). |
| Sync | `/sync/push`, `/sync/pull` y `/sync/resolve`; push cubre tanto entidades como favoritos y stock offline. |
| Media | `/photos/upload` y `/private-media/{warehouse_id}/{media_path}`. La subida concede vista previa temporal solo a su autora; el endpoint privado también verifica referencias vigentes de artículo o borrador y deja de autorizar las rutas antiguas al transferir. |
| Historial y exportación | `/warehouses/{warehouse_id}/activity` y `/warehouses/{warehouse_id}/export`; el export actual incluye cajas, artículos, movimientos de stock y cajas físicas de medicamento. `/import` puede sobrescribir o añadir esas entidades y debe respetar la guardia del traslado. |
| Ciclo de vida y permisos | `/warehouses/{warehouse_id}` (DELETE) y cambios/eliminación de miembros pueden borrar un almacén o cambiar roles mientras se procesa; la confirmación y el commit deben serializarse con esas operaciones y revalidar ambos roles. |

El backend no tiene una cola distribuida de trabajos generales. Intake usa hilos daemon dentro del proceso FastAPI; su estado está en PostgreSQL, pero esos hilos no se recuperan automáticamente tras un reinicio. El CronJob de Kubernetes ejecuta únicamente avisos de caducidad de medicamentos. El traslado usará el registro persistido como fuente de verdad y la reanudación desde `lifespan`, sin introducir infraestructura de producción.

## Goals / Non-Goals

**Goals:** traslado exclusivo (todo o nada), autorizado, idempotente, reanudable y verificable; progreso visible en ambos almacenes; QR estable; historial conservado; dispositivos convergentes tras sincronizar.

**Non-Goals:** elegir caja padre en el destino durante el traslado; fusionar almacenes; renombrar duplicados; traslados sin conexión; límite de tamaño; deshacer automático (un error se corrige con un traslado inverso autorizado).

## Decisions

1. **Revisión.** `POST /warehouses/{origin}/boxes/{id}/transfer-review` con `destination_warehouse_id` devuelve recuentos (cajas, artículos, artículos en papelera, fotos), nombres de caja repetidos en el nivel superior del destino, lotes que se eliminarán con sus borradores sin guardar, bloqueos (caja de entrada, plan de reorganización activo que afecta al subárbol, traslado en curso solapado, lote de intake en procesamiento, comandos offline pendientes de este dispositivo) y una huella del subárbol (IDs y versiones de cajas y artículos, stock). Los destinos ofrecidos son solo almacenes donde la persona es Administradora, distintos del origen.
2. **Confirmación y trabajo.** `POST …/transfer` con huella e `Idempotency-Key` crea un registro `box_transfers` (origen, destino, caja raíz, solicitante, estado `queued|preparing|committing|completed|failed`, contadores de progreso, error) y devuelve 202. Repetir la clave devuelve el mismo traslado. Un único traslado activo por subárbol; los solapados se rechazan. La confirmación y todas las escrituras sobre cajas, artículos, stock, favoritos, lotes y comandos de sync afectados toman primero una guardia transaccional del warehouse de origen en un orden estable y comprueban el estado de traslado antes de modificar filas. Así, una escritura ya iniciada termina antes de fijar el bloqueo o ve el bloqueo y responde 409 «Caja en traslado». Los marcadores de caja/artículo se crean en la transacción final que mueve los datos; durante la preparación, el estado activo proporciona el solo lectura. El cliente deshabilita las acciones visibles en escritorio y móvil, pero el rechazo del servidor es la garantía efectiva.
3. **Ejecución en segundo plano.** Un worker (mismo mecanismo de trabajos del backend; si no existe uno adecuado, tarea en proceso con reanudación al arranque a partir de `box_transfers`) ejecuta: (a) `preparing`: revalida roles en ambos almacenes, huella y bloqueos; copia y verifica cada foto a la ruta privada del destino actualizando el contador; (b) `committing`: una transacción que bloquea origen y destino en orden estable, revalida permisos, huella y bloqueo, actualiza `warehouse_id` de cajas, artículos y registros dependientes conservando IDs, QR, código corto y parentesco interno; deja la raíz sin padre; reescribe `photo_url`; traslada actividad de los elementos, movimientos, cajas físicas, tombstones y favoritos de usuarios con membresía en destino (los demás se eliminan); elimina los lotes dirigidos al subárbol y sus borradores solo en esta transacción; escribe bajas en el feed de origen, altas en el de destino y los eventos de actividad; (c) tras el commit, mueve los bytes antiguos a cuarentena y los purga con limpieza recuperable pasado un plazo. Antes del commit, un fallo elimina copias temporales, conserva íntegros subárbol y lotes en origen y libera la guardia de solo lectura al dejar el traslado en estado `failed`. «Descartar» limpia el trabajo fallido y sus copias; «Reintentar» exige una nueva revisión vigente. Un error de limpieza posterior al commit no revierte el traslado completado: la limpieza se reintenta de forma recuperable.
4. **Progreso.** Disponible para miembros de ambos almacenes vía `GET` del traslado y en las respuestas de caja. En origen, el detalle y la fila de la caja muestran «Trasladándose a otro almacén · N %» (sin nombrar el destino a quien no es miembro de él) y bloquean las acciones de edición. En destino, la lista de Cajas muestra en el nivel superior una entrada provisional «Recibiendo «Nombre» · N %», no navegable hasta completar. El porcentaje sale de fotos y elementos preparados frente al total; la fase de commit se muestra como «Finalizando». La interfaz consulta periódicamente mientras está visible. Al fallar, el origen muestra el error con «Reintentar» (abre una nueva revisión antes de crear otro trabajo) y «Descartar» para Administradores; el subárbol vuelve a ser editable y desaparece la entrada provisional del destino.
5. **QR y enlaces.** Sin cambio de token ni código. Si la persona no es miembro del almacén actual de la caja, la pantalla de escaneo y los enlaces muestran «No tienes acceso a esta caja porque no pertenece a ninguno de tus almacenes», sin revelar nombre ni almacén. Si es miembro, se abre en ese almacén, cambiando el almacén activo si hace falta. Las entradas de «Cajas escaneadas recientemente» se resuelven igual. El código corto conserva el 409 actual cuando coincide con varias cajas accesibles; la interfaz explica la ambigüedad y permite usar el QR o enlace, sin elegir arbitrariamente una caja.
6. **Fotos.** Para servir una foto, el endpoint privado normaliza la ruta y verifica una referencia vigente en `Item.photo_url` o `IntakeDraft.photo_url` del warehouse, además de la membresía. Una carga recién subida tiene una concesión temporal solo para quien la subió, consumida al adjuntarla a un artículo, para mantener la vista previa del formulario. La preparación inventaría las rutas originales y sus variantes y verifica cada copia. Las referencias externas permanecen literales. Si otras cajas o borradores del origen comparten un fichero privado, reciben una copia con ruta distinta antes del commit; las concesiones pendientes de la ruta antigua se eliminan. La confirmación bloquea temporalmente dos traslados activos que compartan una foto para evitar carreras de medios. El commit actualiza las referencias de destino y las del origen de forma atómica; la ruta antigua deja de tener referencia autorizante en origen inmediatamente. Sin cachés públicas.
7. **Sync y offline.** El cambio de origen se publica como baja `transferred_out` de cada caja y artículo (los clientes los retiran sin enviarlos a la papelera); el destino como altas normales, respetando cursores y paginación. La confirmación se bloquea si este dispositivo tiene comandos pendientes del subárbol. El origen conserva marcadores internos mínimos, no exportables y sin destino, con ID, tipo y nombre del elemento trasladado para reconocer comandos offline tardíos sin consultar el artículo ya movido. Un comando de otro dispositivo sobre un elemento trasladado o en traslado crea un conflicto con motivo «El artículo se trasladó a otro almacén; el cambio no se aplicó» y solo `keep_server`/«Descartar» puede resolverlo: la API rechaza `keep_client` sin alterar datos ni cerrar el conflicto. Nunca recrea datos en origen ni aplica el comando en destino.
8. **Historial y auditoría.** Los eventos de actividad de cajas y artículos trasladados pasan al destino. El origen conserva solo «Caja «Nombre» trasladada a otro almacén por Persona» sin enlaces ni recuentos detallados; el destino registra «Caja «Nombre» recibida desde otro almacén» con recuentos. Los planes de reorganización completados o cancelados del origen que mencionan esas cajas quedan como historia sin enlace navegable.

## Risks / Trade-offs

- [Subárbol muy grande sin límite] → preparación incremental reanudable y transacción final solo de metadatos; medir con un subárbol grande en integración PostgreSQL y documentar el tiempo observado.
- [Fotos y base de datos no comparten transacción] → copiar y verificar antes del commit, comprobar referencias actuales al servir, compensar copias ante fallo y mantener cuarentena recuperable en origen.
- [Referencias auxiliares omitidas] → inventario de claves antes de implementar y prueba que compruebe que ninguna fila del subárbol conserva el `warehouse_id` de origen salvo el evento mínimo.
- [Caída del worker] → reanudación desde `box_transfers`; las fases son idempotentes.
- [Bloqueo de escritura prolongado] → el bloqueo de solo lectura se limita al subárbol y se informa en la interfaz.

## Migration Plan

Migración con la tabla `box_transfers`, los marcadores internos de origen para elementos trasladados y los índices necesarios. Desplegar backend (endpoints, worker, resolución QR y comprobación de referencia vigente de media) antes de la interfaz. Revertir interfaz o endpoint no revierte traslados completados; un traslado erróneo se corrige con otro en sentido inverso.

## Open Questions

Ninguna funcional. El mecanismo concreto de worker se fija al inventariar la infraestructura de trabajos existente, sin cambiar el comportamiento especificado.
