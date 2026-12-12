# Proposal

## Why

La búsqueda principal exige actualmente que la consulta completa aparezca como subcadena, por lo que no encuentra artículos cuando sus palabras están separadas en el título o repartidas entre título y descripción. También distingue las vocales con tilde de las que no la tienen, lo que hace que consultas habituales no devuelvan resultados esperados.

## What Changes

- Hacer la búsqueda insensible a mayúsculas y tildes en los campos que ya se pueden buscar.
- Permitir que todos los términos de una consulta aparezcan en cualquier orden y repartidos entre el título y la descripción. Por ejemplo, `led 40w` encuentra «Luz Led de 40W y 3000K».
- Conservar la API de búsqueda existente, sus filtros y la búsqueda en los demás campos compatibles.

## Capabilities

### New Capabilities

### Modified Capabilities

- `search-and-qr`: ampliar la búsqueda de artículos para ignorar tildes y encontrar consultas de varios términos en título y descripción.

## Impact

- Backend: normalización y clasificación de resultados en `backend/app/api/v1/endpoints/items.py`.
- Pruebas: cobertura de búsqueda de términos separados y coincidencias con o sin tildes en `backend/tests/test_slice3_search_tags.py`.
- Frontend: texto de ayuda de la búsqueda principal en `frontend/src/app/home/home.component.ts`, si se actualiza para explicar los criterios nuevos.
- No se prevén cambios de API, dependencias, esquema de datos ni migraciones.
