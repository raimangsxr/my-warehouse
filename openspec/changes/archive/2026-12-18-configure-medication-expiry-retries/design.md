# Design

## Context

Ver `proposal.md`. El CronJob despierta cada 15 minutos. El servicio guarda entregas por almacén, destinatario y periodo, con `attempt_count`, `status` y `last_error`. Actualmente bloquea nuevos intentos tras `smtp:uncertain`; otros fallos no tienen tope. La configuración de avisos ya contiene día y hora por almacén y solo la modifican Administradores.

## Goals / Non-Goals

**Goals:** Política uniforme de reintentos, límite por almacén y visibilidad del agotamiento sin exponer direcciones o datos de salud a otros almacenes.

**Non-Goals:** Garantizar entrega exactamente una vez, confirmar lectura del correo, cambiar la frecuencia del CronJob o enviar de inmediato al editar la configuración.

## Decisions

- Añadir `max_attempts` a la configuración existente con valor de servidor y migración 3, validación 1–10 en API y base de datos. El valor se lee en cada ejecución; así, aumentar el límite permite reanudar entregas pendientes y reducirlo detiene las que ya alcanzaron el nuevo máximo. Es más simple que copiar el límite a cada entrega.
- Contar cada intento del trabajo por `(warehouse_id, recipient_user_id, period)`, incluso si la configuración SMTP causa una excepción antes de contactar al servidor. Una excepción, incluido timeout, desconexión o fallo inesperado, deja `failed` y una categoría de error segura en el registro y log. Solo `delivered` y `attempt_count >= max_attempts` bloquean el siguiente intento.
- Exponer a Administradores el número de entregas agotadas del periodo actual y sus categorías de fallo en Configuración, sin incluir contenido del resumen ni credenciales. Mantener el aislamiento mediante la membresía y `warehouse_id` existentes. Se evita una pantalla nueva para un estado acotado.

## Risks / Trade-offs

- [SMTP acepta un mensaje antes de lanzar una excepción o de que caiga el proceso] → Se admite un posible duplicado en un reintento; documentarlo y conservar la protección de entregas cuyo éxito sí quedó registrado.
- [Caída entre envío y commit de la entrega] → El contador puede no quedar persistido y el límite no es absoluto ante caídas repetidas; documentar esta limitación. Una reserva durable antes del envío requeriría un protocolo de recuperación separado.
- [Cambios de membresía] → Comprobar pertenencia vigente antes de cada intento y limitar consultas administrativas al almacén autorizado.

## Migration Plan

Añadir columna con valor por defecto 3 a las configuraciones existentes. Desplegar backend y migración antes del frontend. La reversión de aplicación puede ignorar la columna; los estados de entrega existentes conservan sus contadores y pasan a la nueva política.
