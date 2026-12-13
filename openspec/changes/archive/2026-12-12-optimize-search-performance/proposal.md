# Proposal

## Why

La búsqueda de Home carga todos los artículos y cajas del almacén, calcula coincidencias y relevancia en Python y después obtiene stock y favoritos; esto se repite al cambiar la consulta. Además, cada montaje de una foto privada vuelve a descargar el binario, aunque el miembro ya lo haya visto. El cambio busca reducir ambos costes sin variar los resultados de búsqueda ni debilitar la autorización de las fotos.

## What Changes

- Llevar el filtrado de candidatos de búsqueda a PostgreSQL y revisar el modelo de artículos para que sus campos buscables puedan consultarse e indexarse juntos, conservando búsqueda por título, descripción, alias, tags, ubicación y ruta de caja, así como la relevancia, los filtros y el contrato actuales.
- Actualizar el documento de búsqueda cuando cambien los campos del artículo y resolver las coincidencias de ruta desde la jerarquía vigente de cajas, sin duplicar la ruta en cada artículo.
- Evitar que respuestas de consultas anteriores sobrescriban la búsqueda más reciente y solicitar las fotos de resultados solo cuando se acerquen al viewport.
- Reducir el trabajo de serialización, stock y favoritos a los artículos que coinciden con la búsqueda y medir la mejora con una carga representativa en PostgreSQL.
- Permitir que el navegador conserve los binarios de fotos privadas y los reutilice tras revalidarlos con el servidor. Cada reutilización debe comprobar autenticación y membresía antes de responder, incluso con un `304`; la caché del Service Worker seguirá excluida y las fotos privadas no estarán disponibles offline.
- Añadir regresiones para la equivalencia de resultados, la invalidación del documento de búsqueda, la carga diferida y revalidación de fotos y el rechazo de miembros retirados.

## Capabilities

### New Capabilities

### Modified Capabilities

- `search-and-qr`: mantener los criterios actuales y definir cómo medir la reducción de latencia de búsqueda.
- `boxes-and-items`: permitir almacenamiento HTTP privado de fotos solo cuando su reutilización se revalide con autorización vigente.

## Impact

- Backend: consulta de artículos y búsqueda recursiva por caja en `backend/app/api/v1/endpoints/items.py` y `boxes.py`; proyecciones de búsqueda en `Item`; migración e índices PostgreSQL; ruta autenticada de media y cabeceras/validadores HTTP.
- Frontend: carga autenticada y diferida de fotos privadas desde `frontend/src/app/core/private-media.directive.ts` y tratamiento de respuestas de búsqueda en Home y detalle de caja.
- Pruebas: regresiones backend y frontend, más una medición de latencia contra PostgreSQL con resultados y tamaño de datos reproducibles.
- Compatibilidad: se mantiene el contrato de búsqueda, los filtros, el debounce existente de 300 ms, el acceso a fotos históricas y la exclusión de APIs y media privada de la caché del Service Worker.
