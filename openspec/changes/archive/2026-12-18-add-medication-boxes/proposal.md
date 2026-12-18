# Proposal

## Why

El inventario actual cuenta unidades de artículos, pero no puede representar varias cajas físicas de un medicamento con caducidades y contenidos diferentes. Tampoco avisa de las cajas próximas a caducar o ya caducadas, por lo que faltan datos y recordatorios para gestionar el botiquín del almacén.

## What Changes

- Añadir un tipo de caja de medicamentos a la jerarquía existente. Puede contener subcajas del mismo tipo, como estantes; no puede contener subcajas normales. Los tipos de caja no se convierten entre sí y los artículos no se mueven entre tipos distintos.
- Cada artículo de una caja de medicamentos representa un medicamento en una sola ubicación y agrupa sus cajas físicas. Cada caja física disponible tiene caducidad `MM/AAAA` y nivel de contenido `mucho` o `poco`. El stock cuenta cajas físicas disponibles y la caducidad visible del artículo es la más próxima; con stock cero, el artículo permanece y no muestra caducidad.
- En medicamentos, `+1` solicita caducidad y contenido; `−1` permite elegir y confirmar la retirada de una caja física, sin pedir motivo. El detalle del artículo muestra su foto, datos y cajas físicas, y permite cambiar el nivel de contenido o retirarlas. Las etiquetas «Caja 1», «Caja 2» se calculan por orden de caducidad.
- Añadir avisos mensuales por correo a todos los miembros vigentes del almacén para cajas que caducan el mes siguiente, este mes o que llevan meses caducadas. La configuración de horario es por almacén, editable por sus Administradores, con valor inicial día 1 a las 02:00. El backend calcula los avisos y un CronJob de Kubernetes lo activa periódicamente.
- Impedir que el intake por lotes guarde artículos en cajas de medicamentos hasta un change posterior dedicado a ese flujo.

## Capabilities

### New Capabilities

- `medication-expiry-notifications`: clasificación mensual, configuración por almacén y entrega de avisos de caducidad.

### Modified Capabilities

- `boxes-and-items`: tipos de caja, cajas físicas por artículo, stock y acciones específicas de medicamentos.
- `offline-and-sync`: impedir que la cola de ajustes simples omita los datos obligatorios de las cajas físicas.
- `ai-and-intake`: limitar el destino de los lotes a cajas normales hasta su adaptación posterior.
- `admin-settings-and-activity`: configuración administrativa de avisos por almacén y su sección en Configuración.

## Impact

Modelos y migraciones PostgreSQL, contratos FastAPI/TypeScript, formularios y detalle de cajas y artículos, stock, movimientos, sincronización, búsqueda y vistas recursivas, importación/exportación, papelera, configuración SMTP, servicio de correo y despliegue Kubernetes. Los artículos y cajas normales conservan su comportamiento. El envío por lotes a cajas de medicamentos queda fuera de alcance y se planificará en otro change.
