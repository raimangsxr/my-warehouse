# Design

## Context

Ver proposal.md. El backend usa `LIMIT 500` pero devuelve `MAX(seq)` global; el cliente guarda `last_seq` directamente en IndexedDB.

## Goals / Non-Goals

**Goals:** cursor seguro y paginación completa, con campos existentes compatibles.

**Non-Goals:** cambiar la tabla de changelog o ejecutar sync al reconectar.

## Decisions

1. `last_seq` será el `seq` de la última fila entregada; si no hay filas, conservará `since_seq` normalizado. `has_more` se calculará por existencia de filas posteriores al cursor entregado. Alternativa: devolver máximo global junto a `next_seq`; implicaría dos cursores con semántica ambigua.
2. El cliente procesará páginas secuencialmente y persistirá cada cursor solo después de procesar esa página. Alternativa: reunir todas las páginas en memoria y guardar al final; aumenta consumo y rehace trabajo tras fallos.
3. Las respuestas existentes aceptarán el campo nuevo opcional; clientes antiguos verán un cursor seguro y podrán repetir pull. El frontend nuevo tratará `has_more` ausente como `false` para compatibilidad durante despliegue escalonado.
4. PostgreSQL asigna `seq` antes del commit; una transacción con `seq=N+1` puede confirmar antes que otra con `seq=N`. El advisory lock tomado en `append_change_log` preservaba el orden de commits, pero se adquiría después de otros row locks. Una transferencia podía conservarlo mientras escribía más filas y formar un ciclo con otro escritor que ya poseía una de ellas. Se sustituye por `LOCK TABLE change_log IN SHARE MODE` al inicio de cada pull, después de la autorización y antes de leer la página. En el aislamiento `READ COMMITTED` usado por la aplicación, ese lock espera a todos los inserts no confirmados (`ROW EXCLUSIVE`) y mantiene fuera a nuevos inserts hasta terminar la lectura; la consulta posterior ve todos los eventos confirmados con secuencias inferiores al cursor entregado. Los productores dejan de adquirir un lock adicional. El pull solo lee las otras tablas y no espera row locks de escritores mientras retiene el lock de tabla. La respuesta se materializa antes de cerrar explícitamente la transacción de lectura con rollback, liberando el lock antes de enviar la respuesta HTTP. No se modifica la tabla ni la API.

## Risks / Trade-offs

- [Un flujo con cambios continuos puede prolongarse] → límite de páginas por acción y mensaje de continuación, conservando cursor seguro.
- [Cliente anterior no drena páginas] → no pierde datos, pero necesita otra acción manual para obtener la siguiente página.
- [Un pull espera a escritores que mantengan inserts de `change_log` sin confirmar y retiene un lock de tabla durante su lectura] → posible latencia del pull y espera breve para nuevos escritores; la consulta está limitada a 500 eventos por página.
- [La garantía depende de `READ COMMITTED`] → si se cambia el aislamiento de las sesiones, hay que revisar la lectura posterior al lock.
