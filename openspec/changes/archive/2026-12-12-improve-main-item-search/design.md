# Design

## Context

Ver `proposal.md` para la motivacion y `specs/search-and-qr/spec.md` para el comportamiento requerido. Hoy `list_items` carga los articulos del almacen, aplica `_search_relevance_score` y ordena los resultados; la puntuacion compara la consulta completa en minusculas con nombre, aliases, tags, descripcion, ruta y ubicacion. Home ya envia `q` tras un debounce de 300 ms, y el servicio HTTP no transforma la consulta.

## Goals / Non-Goals

**Goals:**

- Aplicar los mismos criterios de normalizacion a la consulta y a los campos que ya participan en la busqueda.
- Encontrar coincidencias de todos los terminos en titulo y descripcion sin exigir contiguedad ni orden.
- Conservar la API, los filtros y la relevancia de coincidencias literales que ya existen.

**Non-Goals:**

- Tolerancia a errores tipograficos, stemming, sinonimos o eliminacion de palabras vacias.
- Cambios de persistencia, migraciones, nuevas dependencias o un motor de busqueda externo.
- Cambios en el debounce o en el contrato HTTP de `q`.

## Decisions

1. **Normalizar en backend con una funcion compartida.** Aplicar `casefold` y normalizacion Unicode a consulta y campos antes de comparar; eliminar marcas de acento de las vocales y conservar `ñ` como letra distinta. Asi una consulta `cafe` coincide con `Café`, sin hacer que `ano` coincida con `año`. Las comparaciones existentes de nombre, alias, tag, descripcion, ubicacion y ruta usan esta misma normalizacion.

   Alternativa considerada: normalizar solo en el navegador. Se descarta porque la busqueda tambien se ofrece mediante la API y el comportamiento dependeria del cliente.

2. **Tratar la consulta como terminos unidos por AND para titulo y descripcion.** Separar la consulta por espacios, ignorar segmentos vacios y exigir que cada termino aparezca como subcadena en el titulo o en la descripcion; cada termino puede aparecer en cualquiera de los dos campos. No se exige orden ni adyacencia. Una descripcion nula se trata como texto vacio. Las coincidencias literales completas en los campos auxiliares siguen funcionando como ahora.

   Alternativa considerada: usar OR entre terminos. Se descarta porque devolveria resultados parciales para consultas como `led 40w` y no cumpliria la expectativa del ejemplo.

3. **Extender la puntuacion actual, sin reemplazarla.** Las coincidencias exactas, por prefijo y por subcadena completa en el titulo conservan su prioridad. Las coincidencias con todos los terminos en titulo se priorizan sobre coincidencias repartidas entre titulo y descripcion; aliases, tags, ubicacion y ruta conservan sus categorias actuales. Se mantiene el desempate actual por nombre y fecha.

   Alternativa considerada: ordenar solo por fecha o eliminar la relevancia existente. Se descarta para evitar regresiones en busquedas actuales.

4. **Mantener el flujo actual de Home y la API.** El frontend continua enviando el texto original en `q` y conserva `debounceTime(300)`. Se puede ajustar el placeholder para mencionar titulo y descripcion; la tokenizacion y la normalizacion permanecen en backend para compartir el comportamiento con otros consumidores.

   Alternativa considerada: agregar parametros para modo de coincidencia. No hace falta introducirlos porque el cambio amplia el comportamiento de `q` de forma compatible.

## Risks / Trade-offs

- [El filtrado normalizado sigue recorriendo los articulos ya cargados del almacen] → La ruta actual ya carga la coleccion completa para calcular rutas y relevancia; la normalizacion agrega trabajo proporcional al texto y al numero de terminos, sin nueva consulta ni migracion. Si el volumen crece, medir antes de mover el filtrado a la base de datos.
- [Una consulta con varios terminos puede incluir menos resultados que una busqueda OR] → El criterio AND esta expresado en la especificacion y en la ayuda de Home, para que todos los terminos representen una coincidencia completa.

## Migration Plan

No se requieren migraciones ni cambios de API. El despliegue actualiza backend y, si cambia el placeholder, frontend. El rollback consiste en revertir esos cambios; no hay datos persistidos que transformar.
