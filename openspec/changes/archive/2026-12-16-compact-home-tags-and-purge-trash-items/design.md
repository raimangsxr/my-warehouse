# Design

## Context

`TagCloudComponent` renderiza todas las etiquetas en un flex que se envuelve sin límite. La API devuelve las etiquetas ordenadas por frecuencia. En móvil, Inicio ya muestra la nube completa en una hoja inferior.

La papelera usa el listado de artículos con `deleted_at` y un `DELETE` ordinario que solo hace borrado lógico. `Item` tiene relaciones con favoritos y movimientos; `IntakeDraft.created_item_id` referencia el artículo. Las fotos pueden estar en el almacenamiento privado del warehouse y también ser referenciadas por borradores. La sincronización puede aceptar comandos de creación con IDs de cliente, así que un borrado físico sin lápida permitiría recrear un artículo antiguo.

## Goals / Non-Goals

**Goals:** Mantener una altura máxima de dos filas en la nube de escritorio, preservar el acceso a todas las etiquetas y hacer que el borrado definitivo resista comandos offline atrasados y errores parciales.

**Non-Goals:** Borrar cajas definitivamente, eliminar automáticamente todo el contenido de la papelera o cambiar la hoja móvil.

## Decisions

### Nube adaptable al ancho

El componente de escritorio medirá el espacio disponible y distribuirá etiquetas completas en un máximo de dos filas, reservando lugar para `+N` cuando haya ocultas. Usará el orden recibido (frecuencia descendente) y recalculará con cambios de tamaño. Una etiqueta activa tendrá prioridad visual y el control para quitar el filtro permanecerá accesible. Un recorte CSS por altura ocultaría etiquetas parcialmente y no proporcionaría un contador fiable.

El popup tendrá una altura acotada y desplazamiento vertical, mantendrá los mismos botones y recuentos, y se cerrará al elegir, con Escape o al salir de él. Se devolverá el foco al disparador al cerrar. En móvil se conservará la hoja inferior actual con todas las etiquetas.

### API de eliminación definitiva

Se añadirá una operación explícita para un artículo, distinta del `DELETE /items/{id}` de borrado lógico. El backend exigirá `require_warehouse_administrator`, buscará el artículo dentro del warehouse solicitado y comprobará `deleted_at` bajo bloqueo transaccional. Un contribuyente recibirá 403; un artículo activo, 409; un ID ajeno o inexistente, 404. La UI mostrará la acción solo en la pestaña Artículos para administradores, con confirmación que nombre el artículo o el número de seleccionados y explique que no hay deshacer.

La selección múltiple reutilizará la operación individual en secuencia, con progreso, errores individuales y resumen. No se realizará un borrado masivo ciego que pueda eliminar un artículo restaurado entre la carga y la confirmación.

### Integridad, sincronización y fotos

La operación eliminará favoritos y movimientos del artículo y desvinculará `IntakeDraft.created_item_id` antes de borrar la fila. Conservará eventos históricos de actividad con el nombre ya registrado. Añadirá una lápida duradera mínima por `(warehouse_id, item_id)` y un cambio de sincronización de purga; los clientes que aún guarden el artículo lo retirarán y el servidor rechazará comandos atrasados que intenten recrearlo o modificarlo. Los cursores existentes seguirán siendo válidos.

Se eliminará una foto local solo si la URL se resuelve de forma segura dentro del warehouse y ningún otro artículo ni borrador la referencia. Las URLs externas no se borrarán. La eliminación de la foto se coordinará con la transacción mediante un movimiento reversible a cuarentena y limpieza posterior al commit; un fallo antes del commit restaurará la ruta. Se documentará y probará la recuperación de una limpieza interrumpida para que no quede media privada accesible tras la purga.

## Risks / Trade-offs

- Medir filas con anchos variables y fuentes cargadas tarde puede causar un reparto obsoleto → recalcular al cambiar el tamaño y tras cargar las fuentes; probar anchos estrechos y etiquetas largas.
- Clientes offline pueden reenviar cambios antiguos → lápida duradera y evento de purga en el flujo de sincronización, con pruebas de reproducción y cursor.
- Una foto puede estar compartida o la limpieza puede fallar → comprobar referencias, limitar rutas al warehouse y cubrir rollback y reintento de limpieza.
- El borrado irreversible requiere claridad → confirmación explícita, sin aviso «Deshacer», y mensajes de fallo por artículo.

## Migration Plan

Añadir la tabla de lápidas antes de activar la operación. El despliegue del backend debe preceder al frontend. Revertir la interfaz o el endpoint deshabilita nuevas purgas; los artículos ya purgados no son recuperables. Mantener la lectura de las lápidas durante cualquier rollback para impedir resurrecciones por sincronización.
