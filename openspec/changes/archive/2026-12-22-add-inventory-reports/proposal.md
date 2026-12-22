# Proposal

## Why

Hoy no hay forma de obtener una relación formal y ordenada del contenido de un almacén o de una caja: el inventario solo se consulta pantalla a pantalla y la única salida impresa es la etiqueta QR. Hace falta un informe presentable, con foto y datos de cada artículo, que se pueda revisar en pantalla y llevar a papel (o a PDF desde el navegador) para inventarios, entregas o auditorías.

## What Changes

- Nueva pantalla de **Informe de inventario** (`/app/reports`), solo para Administradores, que muestra una vista previa en pantalla y se imprime con un diseño propio en A4.
- Dos alcances: **almacén completo** o **una caja**. En el informe de una caja se incluyen sus subcajas por defecto, con un interruptor «Incluir subcajas» para limitarlo al contenido directo. El informe es fijo: no hay otros filtros ni opciones de contenido en esta primera versión.
- **Cabecera formal**: a la izquierda el icono y el nombre de la aplicación; a la derecha los datos de generación (título del informe, almacén, alcance, fecha y hora, persona que lo genera). En el informe de una caja se añade su identificación con el código corto y el QR de la caja, generado en el cliente igual que la etiqueta.
- **Resumen** con número de cajas, artículos y unidades totales del alcance.
- **Cuerpo agrupado por caja** en el orden del árbol, con la ruta de cada caja como encabezado y una **card por artículo** en orden alfabético: foto (o marcador «Sin foto»), nombre, nota destacada, descripción, stock, etiquetas y fechas de alta y última modificación; en medicamentos, las cajas físicas disponibles con caducidad y nivel de contenido. Quedan fuera alias, favoritos, historial de movimientos y elementos en la papelera.
- **Impresión**: botón «Imprimir» que solo se activa cuando todas las fotos han cargado o fallado; en papel se ocultan navegación y controles, las cards se distribuyen en **cuadrícula de 2 columnas** sin cortarse entre páginas y cada página lleva un pie con la fecha de generación (y numeración donde el navegador la admita). Exportar a PDF se cubre con «Guardar como PDF» del navegador; no se genera PDF en el servidor.
- **Accesos**: entrada «Informes» en Administración (barra lateral en escritorio y «Más» en móvil) y acción «Generar informe» en el detalle de una caja, visibles solo para Administradores.
- Nuevo endpoint de solo lectura que devuelve el informe completo en una respuesta, restringido a Administradores del almacén y aislado por almacén.

## Capabilities

### New Capabilities

- `inventory-reports`: generación, vista previa e impresión de informes formales de inventario de un almacén o de una caja, con su contenido, autorización y comportamiento en escritorio y móvil.

### Modified Capabilities

- `app-navigation`: la sección Administración de la barra lateral de escritorio incluye la entrada Informes.

## Impact

- **Backend FastAPI**: endpoint `GET /warehouses/{warehouse_id}/report` con esquema Pydantic propio; reutiliza los cálculos de stock, rutas de caja y cajas físicas de medicamento. Sin migraciones ni cambios en datos.
- **Frontend Angular**: ruta `/app/reports` con `warehouseAdministratorGuard`, componente de informe con estilos de impresión, servicio y tipos alineados con el contrato, entrada de navegación y acción en `box-detail.component.ts`. Reutiliza `PrivateMediaDirective` (forzando la carga inmediata) y `qrSvg` de `box-label-print.service.ts`.
- **Pruebas**: pytest de autorización, aislamiento y contenido; unitarias del componente; journey Playwright nuevo en escritorio 1440×900, móvil 390×844 y móvil compacto 320×640, incluida la emulación de medio de impresión.
- **Dispositivos**: hay que comprobar `window.print()` en Safari iOS y en la PWA instalada, donde su soporte es irregular.
- Sin solapamiento de requirements con el change en curso `transfer-box-between-warehouses`.
