# Design

## Context

Ver `proposal.md` y los deltas de `search-and-qr` y `boxes-and-items`. `list_items` carga todos los artículos activos del almacén, prepara rutas de caja y ejecuta el filtrado y ranking en Python; después consulta stock y favoritos para cada resultado. El índice actual de `Item.name` es B-tree y no acelera el `LIKE '%texto%'` que usa la búsqueda recursiva de cajas. `tags` y `aliases` son JSON y no existe una proyección textual indexable.

La directiva `privateMedia` inicia un GET autenticado cada vez que se monta una imagen; al hacerlo ella misma, no aprovecha el atributo HTML `loading="lazy"`. La ruta de media comprueba la membresía mediante una dependencia antes de servir el archivo, mientras el middleware responde `private, no-store`. El Service Worker no tiene grupos de caché para API ni media privada. Producción usa PostgreSQL 16; las pruebas normales también usan SQLite y el workflow de release aplica las migraciones sobre PostgreSQL.

## Goals / Non-Goals

**Goals:**

- Reducir candidatos y trabajo de serialización en búsquedas con texto, manteniendo resultados, puntuación, orden y filtros actuales.
- Evitar solicitudes de fotos que todavía están fuera de pantalla y reutilizar el binario HTTP almacenado solo después de revalidar la autorización.
- Mantener una migración compatible con réplicas antiguas durante el rollout y una ruta funcional de fallback para SQLite.

**Non-Goals:**

- Cambiar qué campos busca Home o modificar el criterio actual, limitado al nombre, de la búsqueda dentro de una caja.
- Introducir paginación, límites de resultados, un motor externo o cambios en el contrato de la API.
- Dar acceso offline a fotos privadas, almacenar APIs autenticadas en el Service Worker o cachear fotos externas de catálogos.

## Decisions

1. **Añadir una proyección textual normalizada al modelo `Item`.** Un campo `search_document` reunirá nombre, descripción, alias, tags y ubicación física, normalizados con las mismas reglas que `_normalize_search_text` para que las vocales acentuadas coincidan y `ñ` siga diferenciándose de `n`. La ruta de caja seguirá derivándose de la jerarquía vigente: se buscan las cajas cuya ruta coincide y se unen sus artículos candidatos, evitando copiar rutas a cada artículo y tener que invalidar miles de filas al renombrar o mover una caja.

   Alternativa considerada: hacer todo el filtrado después de cargar los artículos. Se descarta porque es el coste principal observado. También se descarta materializar la ruta dentro de cada artículo por la propagación y el riesgo de datos obsoletos que implicaría.

2. **Usar `pg_trgm` para coincidencias de subcadena y mantener el ranking existente sobre los candidatos.** La migración de PostgreSQL añadirá el campo y un índice GIN trigram sobre `search_document`, además de un índice trigram funcional sobre `lower(name)` para el filtro de nombre de la búsqueda recursiva. El SQL generará un conjunto candidato que contiene todos los términos de la consulta; `_search_relevance_score` seguirá decidiendo las coincidencias exactas y su orden, pero solo recorrerá ese conjunto. Las coincidencias de ruta se incorporarán desde el mapa de cajas. No se impondrá una longitud mínima: consultas de uno o dos caracteres conservan resultados aunque PostgreSQL no pueda aprovechar el índice trigram.

   `search_document` será nullable para que una réplica antigua pueda seguir escribiendo durante un despliegue gradual. Un hook ORM lo calculará al insertar o actualizar artículos por las rutas existentes de edición, sincronización, importación e intake. Una protección en PostgreSQL invalidará la proyección cuando un escritor antiguo cambie un campo buscable sin actualizarla. El query incluirá las filas sin proyección y aplicará el matcher actual como fallback; un índice parcial por warehouse permite localizar esas filas. Así, una escritura antigua no desaparece de los resultados durante el rollout. En SQLite, la misma consulta conserva la semántica con `LIKE`, sin índices GIN.

   Alternativa considerada: migrar el orden de relevancia a un ranking FTS. Se descarta porque cambiaría los resultados y el orden ya esperados, y no resuelve directamente las coincidencias parciales de subcadena.

3. **Cancelar solicitudes de búsqueda desfasadas en el cliente.** Home y detalle de caja mantendrán el debounce actual de 300 ms, pero cada nueva consulta sustituirá la petición anterior. La API sigue respondiendo con la lista completa correspondiente a `q`; el cliente solo aplica la respuesta de la consulta más reciente.

   Alternativa considerada: aumentar el debounce. Se descarta porque añade espera percibida a cada búsqueda y no reduce el trabajo de una solicitud que ya empezó.

4. **Diferir la descarga de fotos visibles mediante `IntersectionObserver`.** La directiva observará las imágenes marcadas `loading="lazy"` y solo iniciará el GET autenticado al acercarse al viewport; las vistas de detalle sin carga diferida seguirán cargando al mostrarse. Se desconectará el observer y se cancelará cualquier solicitud pendiente al cambiar la URL o destruir el elemento.

   Alternativa considerada: confiar únicamente en `loading="lazy"`. No sirve aquí porque la directiva inicia `HttpClient.get` antes de que el navegador tenga un `src` que pueda cargar de forma diferida.

5. **Permitir almacenamiento HTTP con revalidación obligatoria.** La ruta `/api/private-media/**` responderá con `Cache-Control: private, no-cache, must-revalidate` y un `ETag` estable para el contenido. El navegador conserva una copia privada y el cliente HTTP del navegador envía un validador antes de volver a usarla. Un GET condicional validará primero la autenticación y la membresía vigente y solo después podrá devolver `304 Not Modified`; una denegación nunca autoriza los bytes locales. Se conserva `Vary: Authorization`. Las respuestas de error y la ruta histórica `/media/**` seguirán con `no-store`. No se añade ningún grupo de media al Service Worker. La directiva también evita iniciar la carga cuando `navigator.onLine` es falso y revoca el `blob:` mostrado al recibir el evento `offline`; así, el binario HTTP conservado no aparece en una vista offline.

   Alternativa considerada: un TTL largo o `stale-while-revalidate` en el Service Worker. Se descarta porque puede mostrar una foto privada tras retirar la membresía o sin comprobar acceso con el servidor. La caché HTTP puede conservar los bytes en el perfil del navegador, pero exige red para revalidarlos; es una caché de transferencia, no una función offline.

6. **Medir la mejora sobre PostgreSQL con una referencia comparable.** Antes de optimizar se capturará el p95 de un conjunto fijo de consultas sobre 10.000 artículos activos; tras el cambio se repetirá con la misma versión de PostgreSQL, datos, filtros, calentamiento y número de solicitudes. Se revisarán `EXPLAIN (ANALYZE, BUFFERS)` para confirmar el uso de los índices en consultas selectivas y se compararán los IDs y el orden con la referencia. El objetivo acordado en el delta es reducir el p95 al menos un 30 %.

## Risks / Trade-offs

- [Los índices GIN aumentan el tamaño de la base y el coste de escrituras] → Medir tamaño y latencia de altas/ediciones en la base de benchmark; mantener solo los índices que demuestren mejora.
- [El entorno de producción podría no permitir crear `pg_trgm`] → Verificar la migración con PostgreSQL 16 y confirmar que el rol de migración puede habilitar la extensión antes del release; si no puede, revisar el diseño del índice antes de seguir.
- [Las búsquedas de uno o dos caracteres y almacenes con muchos resultados seguirán procesando más candidatos] → Preservar su comportamiento y acotar el objetivo de rendimiento a consultas selectivas de tres o más caracteres, sin truncar resultados.
- [Un navegador puede desalojar la caché HTTP, y cada renovación de token puede reducir las coincidencias por `Vary: Authorization`] → Tratar el almacenamiento como una optimización best-effort; una descarga completa siempre sigue disponible para un miembro vigente.
- [La migración puede tener que normalizar muchas filas] → Backfill idempotente, medir duración con PostgreSQL y dejar la columna nullable para que el despliegue gradual no falle ante una escritura de una réplica anterior.

## Migration Plan

1. Añadir `search_document` nullable, habilitar `pg_trgm`, rellenar las filas existentes con la misma normalización de runtime y crear los índices GIN y parcial. Instalar la protección que deja el documento a `NULL` si una réplica antigua modifica campos buscables sin recalcularlo.
2. Desplegar backend y frontend. La versión nueva genera la proyección antes de persistir cada `Item`; las consultas incluyen filas nulas mediante el matcher previo mientras dure cualquier solapamiento de versiones.
3. Validar regresiones semánticas en SQLite y PostgreSQL, migración limpia, invalidación en escrituras heredadas, benchmark de latencia y respuestas HTTP de media `200`, `304` y denegación.
4. Para rollback, volver primero a la versión anterior de la aplicación y conservar las columnas e índices aditivos hasta que ninguna versión nueva los use. Revertir la política de cabeceras a `no-store` evita nuevas reutilizaciones; la respuesta anterior marcada `no-cache` exige revalidación antes de servir sus bytes.
