# Design

## Context

Ver `proposal.md`. `add-medication-boxes` añade el tipo de caja y las cajas físicas por artículo, y restringe provisionalmente intake a cajas normales. Hoy cada `IntakeDraft` contiene `quantity` y el guardado crea un artículo nuevo con un movimiento inicial por esa cantidad. Un borrador guardado admite ajustes numéricos posteriores, incompatibles con cajas físicas identificadas. La revisión de lote refresca borradores mientras se procesan fotos y permite confirmación parcial.

## Goals / Non-Goals

**Goals:** Reutilizar el flujo de foto y borrador existente, exigir datos por cada caja física antes de confirmar y mantener la igualdad entre stock y cajas disponibles del artículo creado.

**Non-Goals:** Reconocer caducidad automáticamente desde la foto, agrupar borradores homónimos, añadir unidades a un artículo existente, mover un lote entre cajas de distinto tipo o cambiar el comportamiento de cantidades de lotes normales.

## Decisions

### Dependencia y alcance del cambio

Implementar después de `add-medication-boxes`, usando sus contratos y servicios de validación/creación de cajas físicas. La restricción del primer change está expresada como condicional mientras intake no solicite metadatos por caja; este change satisface esa condición. Mantener el destino único por lote: todos los borradores del lote se guardan en la caja seleccionada. Es preferible a destinos por borrador porque el flujo actual y el contexto de la captura usan un único `target_box_id`.

### Persistencia del borrador

Añadir registros de cajas físicas propuestas asociados a `IntakeDraft`, con posición estable, mes/año y contenido editables antes de guardar. La cantidad del borrador de medicamento se deriva de las filas; incrementar añade una fila incompleta y reducir quita la última fila aún no confirmada. La interfaz puede reutilizar datos de una fila al añadir otra, pero exige revisión explícita de cada caja y no presupone que compartan caducidad. Persistir las filas en servidor evita perderlas en el refresco periódico o en otro dispositivo. Para lotes normales se conserva el campo numérico actual.

Un borrador de medicamento solo es guardable si está en el estado de procesamiento adecuado, tiene nombre y todas sus filas son válidas. La completitud se calcula en backend y se expone al frontend para el contador y la acción de guardado; no se confía en un indicador enviado por el cliente. Un borrador identificado por IA puede necesitar completar cajas aunque su nombre ya esté listo. La revisión no debe marcarlo como guardado ni incluirlo en un guardado parcial antes de ello.

### Confirmación y reintentos

Al confirmar, revalidar membresía, caja destino activa y tipo `medication`. Bloquear el lote/borrador y crear, por cada borrador completo, artículo, cajas físicas, movimiento inicial por la cantidad, actividad y eventos de sync en una transacción. Vincular `created_item_id` en la misma transacción; un reintento salta los borradores ya vinculados. Se mantiene la confirmación parcial de borradores completos y el resultado por borrador del flujo actual. La transferencia de foto temporal se coordina con el commit y su recuperación para evitar un artículo confirmado que apunte a un archivo perdido.

Para un borrador de medicamento ya guardado, el `PATCH` de `quantity` devuelve un error de dominio; el frontend oculta el stepper y enlaza al detalle del artículo creado. Allí se reutilizan las operaciones de alta y retirada de caja física del primer change. No se convierte `quantity` del borrador guardado en un segundo contador de stock mutable: la vista muestra el stock actual del artículo cuando lo necesita.

### Contratos y experiencia de usuario

Las respuestas de lote/borrador indican el tipo de destino, las filas de cajas propuestas y si el borrador es guardable; las entradas de cajas propuestas se validan por API y pertenecen al mismo almacén y borrador. En la cuadrícula y editor de revisión, un borrador de medicamento muestra la cantidad de cajas completas e incompletas, sus fechas `MM/AAAA` y niveles. El guardado parcial cuenta únicamente borradores listos **y** completos. La UI de lotes normales y su API continúan aceptando `quantity` sin filas de cajas. Los cambios de datos de una caja propuesta y del número de filas deben sobrevivir al refresco de cinco segundos sin sobrescribir una edición local pendiente.

## Risks / Trade-offs

- [El procesamiento IA cambia el estado mientras se editan cajas propuestas] → Separar completitud de metadatos de estado de procesamiento y probar refrescos concurrentes.
- [Confirmación repetida crea artículo o stock doble] → Bloqueo de borrador, vínculo `created_item_id` y reutilización de idempotencia del servicio de cajas físicas.
- [Cliente antiguo envía `quantity` sin cajas físicas] → Validar en backend según tipo de destino y rechazar el borrador de medicamento sin mutaciones.
- [Foto temporal movida pero transacción fallida] → Mantener o recuperar el archivo de borrador y limpiar solo tras commit confirmado.
- [Cambio de stock posterior desde lote rompe la igualdad] → Rechazar `quantity` para borradores de medicamentos guardados y enlazar a la ficha.

## Migration Plan

1. Requiere que el primer change esté implementado y su esquema desplegado. Añadir la persistencia de cajas propuestas con migración compatible; lotes y borradores existentes conservan destino normal y cantidad numérica.
2. Desplegar backend que acepta ambos tipos de lote y valida por tipo antes de mostrar la nueva selección en frontend.
3. Habilitar la UI de revisión de medicamentos y verificar guardado completo, parcial y reintento en staging. El rollback de aplicación deshabilita de nuevo el destino de medicamentos sin borrar borradores existentes; no convertir borradores incompletos a artículos normales.
