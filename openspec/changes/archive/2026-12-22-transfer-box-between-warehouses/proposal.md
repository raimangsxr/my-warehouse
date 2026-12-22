# Proposal

## Why

Una caja que se lleva definitivamente a otro almacén necesita llevar consigo su contenido, fotos e historial, sin dejar acceso desde el origen y sin perder la validez de su QR físico. Hoy solo es posible recreándola a mano, lo que rompe etiquetas, historial y stock.

Este change se separó de `improve-inventory-mobile-editing-and-search` para entregarlo de forma independiente.

## What Changes

- Acción «Mover a otro almacén» en el detalle de caja, solo para quien es Administradora en origen y destino, con revisión previa (destino, recuentos, nombres repetidos, lotes que se eliminarán y bloqueos) y confirmación explícita.
- Traslado en segundo plano, sin límite de tamaño, con progreso visible en la caja tanto en el almacén de origen como en el de destino; el subárbol queda en solo lectura mientras dura.
- La caja llega al nivel superior del destino, con todas sus subcajas, artículos (incluidos los de papelera), fotos, stock, cajas físicas de medicamento, favoritos de miembros del destino y su historial de actividad. Después puede recolocarse con el movimiento de cajas existente.
- Los nombres repetidos en destino se permiten y se avisan; IDs, QR y código corto se conservan.
- El QR sigue siendo válido e independiente del almacén: un miembro del destino abre la caja; quien no pertenece al almacén de la caja ve que no tiene acceso porque no pertenece a ninguno de sus almacenes. El código corto se conserva y mantiene la respuesta de ambigüedad cuando otro código igual ya existe.
- Los lotes de intake dirigidos a cajas del subárbol se eliminan solo en el commit exitoso, avisando antes de sus borradores sin guardar; un fallo previo los conserva. Un plan de reorganización activo que afecte al subárbol bloquea el traslado hasta terminarlo o cancelarlo.
- Tras sincronizar, los dispositivos del origen retiran la caja y su contenido, y los del destino los reciben. Los comandos offline antiguos del origen se convierten en conflictos identificables y solo descartables, también desde la API, sin recrear datos.
- En el origen queda solo un evento de actividad «Caja trasladada a otro almacén» sin enlace a los datos.

## Capabilities

### New Capabilities

- `cross-warehouse-box-transfer`: traslado definitivo, autorizado, en segundo plano y con progreso de un subárbol de cajas entre almacenes independientes.

### Modified Capabilities

- `search-and-qr`: resolución de QR y enlaces de cajas trasladadas y mensaje de acceso denegado.
- `offline-and-sync`: bajas/altas de traslado en el feed y conflicto para comandos contra elementos trasladados.
- `boxes-and-items`: fotos de artículos trasladados servidas solo desde el destino.
- `admin-settings-and-activity`: evento de traslado en origen y destino e historial trasladado.

## Impact

Backend FastAPI (endpoint de revisión/confirmación, trabajo en segundo plano, modelo de traslado y migración), media privada, sync y conflictos, intake, reorganización, actividad y favoritos; frontend Angular de detalle y listado de cajas, escaneo, sync y conflictos. Requiere pruebas de integración PostgreSQL reales y de media. Recorridos comprobados en escritorio 1440×900, móvil 390×844 y móvil compacto 320×640.
