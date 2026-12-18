# Design

## Context

Ver `proposal.md`. Hoy `Box` no tiene tipo, `Item` pertenece a una sola caja, el stock se obtiene sumando `StockMovement` y toda creación individual genera un movimiento inicial `+1`. Las rutas de items, cajas, intake, sync e importación pueden escribir esas entidades. El frontend encola ajustes simples sin conexión. SMTP ya se configura por almacén, pero no existe un programador periódico de avisos; Kubernetes despliega un backend sin CronJob para esta función.

## Goals / Non-Goals

**Goals:** Mantener como invariante que, para un medicamento, el stock contabilizado por movimientos coincide con el número de cajas físicas disponibles; validar todas las rutas de escritura; conservar el historial y la separación entre almacenes; permitir tipos futuros de caja sin rehacer la jerarquía.

**Non-Goals:** Adaptar la entrada por lotes para capturar caducidades por unidad; mover una misma caja física entre artículos; gestionar dosis, posología o recomendaciones clínicas; convertir cajas normales existentes en cajas de medicamentos.

## Decisions

### Tipo de caja y jerarquía

Añadir un discriminador `kind` estable (`normal`, `medication`) a `boxes`, con `normal` como valor por defecto para filas y clientes existentes. Mantener la entidad y API de caja como contrato superior; las reglas de cada tipo se centralizan en servicios de dominio. Es preferible a herencia de tablas SQLAlchemy ahora: la jerarquía, los identificadores, las rutas QR y casi todos los campos son compartidos, y se evita duplicar consultas y migraciones para cada subtipo futuro. Las características específicas pueden vivir en tablas especializadas cuando aparezcan.

Una caja `medication` puede ser raíz, estar bajo una caja normal o bajo otra `medication`. Un padre `medication` solo admite hijos `medication`; se validan creación, movimiento, importación y comandos de sync, incluidos subárboles. `kind` no se expone como campo editable en `PATCH`. La caja de entrada permanece `normal`. Un artículo solo se mueve entre cajas de igual `kind`, también en operaciones masivas y resolución de conflictos.

### Cajas físicas y stock

Añadir una tabla de cajas físicas con ID estable, `warehouse_id`, `item_id`, mes y año de caducidad, nivel `mucho`/`poco`, fecha de retirada y marcas de auditoría. Guardar mes y año en columnas numéricas validadas evita fechas ficticias y facilita orden y consulta mensual. Un registro retirado permanece para historial, pero no cuenta ni genera avisos. Etiquetas «Caja N» son ordinales de presentación por `(año, mes, fecha de creación, id)` entre cajas disponibles; se recalculan tras cada cambio y no se persisten.

La suma del ledger `StockMovement` sigue siendo el stock oficial y se mantiene igual al conteo de cajas físicas no retiradas para medicamentos. Crear artículo en caja `medication` exige la primera caja física y movimiento `+1` en la misma transacción; `+1` añade una caja y movimiento `+1`; retirar marca una caja y añade movimiento `−1`. Se bloquea la fila del artículo durante cada operación para serializar altas y retiradas concurrentes y se usan IDs de comando únicos para reintentos. El endpoint de ajuste simple existente rechaza medicamentos; los endpoints nuevos reciben datos de la caja física o su ID. La API calcula la caducidad próxima desde cajas disponibles; con cero devuelve `null`. Cambiar `mucho`/`poco` no mueve stock.

Una edición ordinaria de metadatos de un medicamento puede usar el `PATCH` actual. Crear, mover, restaurar, importar, purgar o resolver un conflicto debe preservar la relación entre artículo, tipo de caja, cajas físicas y ledger. La papelera excluye artículos o cajas borrados de avisos; restaurar recupera las cajas físicas que seguían disponibles, y la purga las elimina junto al artículo conforme al flujo existente.

### Contratos y experiencia de usuario

Extender respuestas de caja/artículo con tipo y, para medicamentos, caducidad próxima y cajas físicas disponibles en el detalle. El formulario de artículo exige caducidad y contenido inicial al elegir una caja `medication`; el selector impide cambios entre tipos y el servidor vuelve a validarlos. Tarjetas, filas y panel de detalle conservan `+1/−1`: para medicamentos abren diálogos de alta o selección y confirmación de retirada; para normales mantienen el flujo actual. La edición de contenido de una caja física existente solo aparece en el detalle. La ruta de caja completa identifica medicamentos homónimos en estantes diferentes. Ordenar por caducidad pone primero los meses vencidos.

Las acciones de medicamento requieren red; no se convierten en comandos offline de ajuste simple. El cliente distingue error HTTP de fallo de conectividad y no muestra como guardada una acción no confirmada. La API y el procesador de sync rechazan `stock.adjust` simple sobre medicamentos. El pull incremental publica los cambios de cajas físicas y del stock sin modificar la semántica de cursores. Las operaciones normales mantienen su cola actual.

### Intake e importación/exportación

El selector de destino de intake oculta cajas `medication`; creación, cambio de destino y confirmación también se validan en backend para evitar eludir la regla por API o por cambios concurrentes. La adaptación del lote a metadatos por caja física queda en otro change.

Ampliar el formato de exportación con tipo de caja, cajas físicas e historial de retiradas, manteniendo importación de snapshots antiguos de cajas normales. Las importaciones nuevas validan relaciones, jerarquía, aislamiento de almacén y concordancia entre stock y cajas disponibles antes de confirmar. Un snapshot incompleto de medicamentos se rechaza sin modificar datos existentes. Se debe probar round trip, incluida restauración de artículos con stock cero.

### Avisos y programación

Guardar la configuración de avisos por `warehouse_id` con día del mes (1–28) y hora local (0–23), y usar una zona horaria única de la aplicación, inicialmente `Europe/Madrid`. El valor por defecto es día 1 a las 02:00. El límite 28 evita días inexistentes. Un CronJob de Kubernetes despierta un comando del backend periódicamente; el backend determina qué almacenes han alcanzado su horario mensual. Esto permite cambiar la hora desde Configuración sin editar recursos Kubernetes. Si el reloj local salta una hora por horario de verano, se ejecuta en el primer disparo posterior; el registro mensual evita repetirlo cuando una hora se repite.

La consulta toma únicamente cajas físicas disponibles en artículos y cajas activos. Para el mes de comprobación M: caducidad M+1 = «el mes que viene», M = «este mes», caducidad anterior = «hace N meses». Las cajas con fechas posteriores no generan aviso. Se agrupan las entradas por almacén y destinatario, mostrando ruta del estante y fecha de cada caja; se envía un correo por miembro vigente y mes, sin mensajes vacíos. Se usa SMTP del almacén y se señala en Configuración cuando falta. Una tabla de entregas por `(warehouse_id, recipient_user_id, period)` coordina concurrencia y reintentos; solo los destinatarios pendientes o con fallo confirmado se reintentan. Se registran errores sin secretos ni contenido sensible. Ante un resultado SMTP incierto tras una caída de proceso puede haber duplicado: SMTP no ofrece confirmación transaccional con PostgreSQL; documentar esta limitación y no prometer entrega exactamente una vez.

## Risks / Trade-offs

- [Desajuste entre ledger y cajas físicas por una ruta de escritura olvidada] → Centralizar validación/transacción, bloquear ajustes simples y probar API directa, sync, intake, importación y movimientos masivos.
- [Retirada concurrente de la misma caja o reenvío] → Bloqueo de artículo, ID de comando único y actualización condicional de la caja física; rechazo sin restar otra unidad.
- [Correo con datos de salud a destinatarios incorrectos] → Consultar membresía vigente al enviar, aislar por `warehouse_id`, usar SMTP del almacén, evitar datos sensibles en logs y no incluir almacenes ajenos en un correo.
- [Caída entre aceptación SMTP y registro de éxito] → Registrar intentos y resultados, evitar duplicados conocidos y declarar la ventana de resultado incierto.
- [Migración o importación con datos incompletos] → Tipo `normal` por defecto y validación íntegra del snapshot antes de escribir; no convertir registros existentes implícitamente.

## Migration Plan

1. Añadir columnas y tablas con migración compatible: todas las cajas existentes son `normal`; ningún artículo existente requiere cajas físicas.
2. Desplegar backend que conoce ambos tipos antes de exponer la nueva interfaz. Mantener compatibilidad de respuestas y del formato antiguo de importación.
3. Desplegar frontend y CronJob. El job no envía mensajes hasta que existan cajas físicas relevantes, SMTP configurado y un horario vencido.
4. Verificar migración, coherencia de stock, importación/exportación y ejecución única mensual en staging. El rollback de aplicación exige desactivar el CronJob primero; las nuevas tablas pueden permanecer sin borrar datos hasta una reversión planificada.
