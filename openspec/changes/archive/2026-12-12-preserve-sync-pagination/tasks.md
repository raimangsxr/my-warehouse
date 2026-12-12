# Tasks

## 1. Cursor de API

- [x] 1.1 Devolver `last_seq` de última fila entregada y `has_more`, manteniendo `since_seq`; probar 0, 500, 501 y 1001 cambios en orden sin omisiones.
- [x] 1.2 Probar reanudación después de una página, incluyendo inserciones concurrentes y cursor sin filas nuevas.

## 2. Cliente incremental

- [x] 2.1 Drenar páginas secuencialmente y guardar cursor solo tras procesar cada respuesta; probar interrupción y reintento sin salto.
- [x] 2.2 Tratar `has_more` ausente en backend anterior y limitar una acción manual prolongada con continuación visible; probar ambas rutas.

## 3. Integración

- [x] 3.1 Ejecutar suites backend/frontend, build y `openspec validate --all --strict`; verificar flujo local de más de 500 cambios.

## 4. Orden de commit concurrente

- [x] 4.1 Reproducir la pérdida por secuencias asignadas antes del commit en PostgreSQL real y revisar todos los productores.
- [x] 4.2 Investigar y probar la primera serialización de secuencias mediante advisory lock, luego sustituida por el defecto de deadlock confirmado.
- [x] 4.3 Determinar si NG0205 es una regresión del change y repetir todas las validaciones.

## 5. Eliminar el deadlock del productor

- [x] 5.1 Sustituir el advisory lock del productor por una barrera de lectura en pull y comprobar el orden de locks en todos los productores.
- [x] 5.2 Probar en PostgreSQL real la reproducción del deadlock anterior, su ausencia con la barrera, commits fuera de orden, rollback, transferencias concurrentes y ausencia de omisiones o duplicados.
- [x] 5.3 Ejecutar todas las validaciones finales y revisar permisos, aislamiento y alcance.

## 6. Cierre del lock de lectura

- [x] 6.1 Liberar el lock al materializar la página y comprobar que la sesión no mantiene una transacción abierta.
- [x] 6.2 Probar en PostgreSQL pulls simultáneos con escrituras, asignación de `seq` al insertar y ausencia de espera evitable.
- [x] 6.3 Sincronizar la delta spec, archivar el change y ejecutar las validaciones finales.
