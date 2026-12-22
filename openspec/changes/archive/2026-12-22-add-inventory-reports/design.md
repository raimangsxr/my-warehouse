# Design

## Context

Ver proposal.md (Why). Estado actual relevante:

- Los artículos se sirven con `ItemResponse`; el stock se obtiene sumando `StockMovement` (`_stock_map` en `items.py`), la ruta de caja con `_box_path_from_map` y la caducidad de medicamentos desde `MedicationBox` (`services/medication_expiry.py`). Las cajas forman un árbol mediante `parent_box_id`, tienen `kind` (`normal`/`medication`) y la caja de entrada se marca con `is_inbound`.
- Las fotos son media privada: `PrivateMediaDirective` las descarga con autenticación como blob y solo cuando la imagen entra en pantalla (`IntersectionObserver`). La media privada queda fuera de la caché PWA.
- La única impresión actual es `BoxLabelPrintService`, que abre una ventana nueva y genera el QR en el cliente con `qrSvg`/`labelQrUrl` (QR solo bajo HTTPS).
- La navegación se declara en `frontend/src/app/shell/navigation.ts` (entradas `adminOnly` de la sección `admin`), y la misma lista alimenta la barra lateral de escritorio y «Más» en móvil. Las rutas de Administración usan `warehouseAdministratorGuard` y, en el backend, `require_warehouse_administrator`.
- En el árbol de trabajo hay cambios sin commitear del change `transfer-box-between-warehouses` (endpoints, sync y conflictos). Este change no debe mezclarse con ellos.

## Goals / Non-Goals

**Goals:**
- Un documento único que sirva a la vez de vista previa en pantalla y de documento impreso, sin ventanas auxiliares.
- Una sola petición coherente para todo el contenido del informe, sin consultas N+1.
- El mismo recorrido en escritorio, móvil y móvil compacto.

**Non-Goals:**
- Generar PDF en el servidor, enviar el informe por correo o programar informes.
- Opciones de contenido (filtros, fotos sí o no, campos configurables), historial de movimientos, alias, favoritos y papelera.
- Funcionar sin conexión o guardar informes generados.
- Registrar la generación en Actividad.

## Decisions

### 1. Página de la aplicación con `@media print` en lugar de ventana nueva o PDF en servidor
El informe es una ruta (`/app/reports`) dentro del shell, que se imprime con `window.print()` y una hoja de estilos de impresión.
- **Por qué**: aprovecha la sesión y los blobs de las fotos privadas ya cargadas, la vista previa coincide con el papel y «Guardar como PDF» del navegador cubre la exportación sin añadir dependencias.
- **Alternativas descartadas**: una ventana nueva como la de la etiqueta no tiene la autenticación ni los blobs y habría que copiar cada imagen. Un PDF en el servidor (WeasyPrint u otro) añade una dependencia nativa, CPU y una superficie de acceso a media, y el propietario lo descartó.
- **Impresión**: en `@media print` se ocultan el shell (enlace «Saltar al contenido», barra lateral, barra superior, barra inferior e indicador de sincronización) y la barra de herramientas del informe. Se usa la página con nombre `@page mw-report { size: A4; margin: 14mm 12mm 18mm }`, asignada a `body` y no al documento del informe: asignarla dentro provocaría una primera página en blanco. La cuadrícula es `grid-template-columns: repeat(2, 1fr)`, con `break-inside: avoid` en las cards y `break-after: avoid` en los encabezados de grupo. Los estilos globales solo se aplican con la clase `mw-report-open` en `body`, que el componente pone al montarse y retira al destruirse.
- **Pie de página**: en Chromium se repite en todas las páginas mediante margin boxes de `@page`. `@bottom-left` muestra el texto del pie, que llega por la variable `--mw-report-footer` definida en `<html>`, porque las margin boxes solo heredan del elemento raíz. `@bottom-right` muestra «Página N de M». Chromium se detecta por `navigator.userAgentData` y se marca con la clase `mw-print-margin-boxes`. En el resto de motores se usa un pie `position: fixed` solo para impresión, y la numeración es la del diálogo del navegador. Queda pendiente confirmarlo en Safari con un dispositivo real (ver tasks 4.3).

### 2. Endpoint dedicado `GET /api/v1/warehouses/{warehouse_id}/report`
- **Parámetros**: `box_id` (opcional) e `include_subboxes` (por defecto `true`, solo se aplica con `box_id`). Dependencia `require_warehouse_administrator`.
- **Respuesta** (`InventoryReportResponse`):
  - `generated_at` (hora del servidor en UTC) y `generated_by` (`display_name` o, si no tiene, el email).
  - `warehouse` (`id`, `name`).
  - `scope`: `{ kind: "warehouse" }` o `{ kind: "box", box: { id, name, path, short_code, qr_token, kind }, include_subboxes }`.
  - `summary`: `box_count`, `item_count`, `total_units`.
  - `boxes`: lista plana en orden de árbol, con `{ id, name, path, depth, kind, is_inbound, items: [...] }`. Cada item lleva `{ id, name, description, highlight_note, photo_url, tags, stock, created_at, updated_at, medication_boxes: [{ id, expiry_month, expiry_year, content_level }] }`.
- **Consultas**: se cargan todas las cajas no borradas del almacén de una vez, se construye el árbol en memoria (con la misma protección contra ciclos que `_box_path_from_map`) y se filtra el subárbol. Después se hace una consulta de items del conjunto de cajas con `deleted_at IS NULL`, una agregada de stock (se reutiliza `_stock_map`, movido a `services/stock.py`) y una de `MedicationBox` con `removed_at IS NULL`. Siempre son cuatro consultas, sea cual sea el tamaño.
- **Orden**: las cajas hermanas por nombre y los artículos por nombre, ambos con orden de español (`casefold` más normalización de acentos con `unicodedata`), en Python, para no depender de la collation de la base de datos. La caja de entrada va primero entre las raíces, igual que en el explorador.
- **Errores**: caja inexistente, borrada o de otro almacén → 404 `Box not found`. Sin membresía o rol → 401/403 mediante la dependencia existente. Respuesta con `Cache-Control: no-store`.
- **Coherencia**: todas las consultas se ejecutan en la misma transacción de la sesión. En PostgreSQL se fija `REPEATABLE READ` para esa transacción de solo lectura, de modo que resumen, cajas e items reflejan un mismo instante aunque haya escrituras concurrentes.
- **Contrato**: interfaces TypeScript equivalentes en `frontend/src/app/services/report.service.ts`.
- **Alternativa descartada**: componer el informe en el cliente con los endpoints actuales. Supone muchas peticiones, una foto inconsistente del inventario y paginación de listados que no encaja con un documento completo.

### 3. Fotos: carga forzada y seguimiento
`PrivateMediaDirective` ya carga de inmediato cuando la imagen no lleva `loading="lazy"`, así que no hace falta un input `eager`. Gana la salida `mediaSettled`, que emite `loaded` al dispararse el `load` de la imagen, o `error` ante un fallo HTTP, falta de conexión, una URL inválida o una imagen que no se puede decodificar. Emite una sola vez por foto asignada. El componente del informe cuenta las fotos pendientes, muestra «Cargando fotos x de N» y activa Imprimir cuando no queda ninguna. Las descargas se limitan a 4 simultáneas: el componente solo asigna la URL a la foto de índice `i` cuando `i < fotos resueltas + 4`, para no saturar la red ni el backend en informes grandes. Las fotos se muestran con `object-fit: contain` en un marco fijo de 4:3 con fondo neutro, siguiendo el encuadre centrado vigente.
- **Alternativa descartada**: miniaturas generadas en el servidor. No existen hoy y requerirían almacenamiento y migración; se deja para una mejora posterior si el volumen lo pide.

### 4. QR de la caja reutilizando `qrSvg` y `labelQrUrl`
Se reutilizan las funciones ya exportadas de `box-label-print.service.ts`, sin moverlas, para insertar el SVG en la identificación de la caja. Bajo HTTP se omite el QR y se muestra un aviso, igual que en la etiqueta.

### 5. Estructura de UI y recorrido
- **Ruta**: `/app/reports` con `warehouseSelectedGuard` y `warehouseAdministratorGuard`. Query params `boxId` e `includeSubboxes=0|1`, de forma que el estado sea enlazable y sobreviva a la recarga. Volver usa `returnTo` cuando se llega desde una caja.
- **Barra de herramientas** (solo en pantalla), con estilo `position: sticky`:
  - selector de alcance («Almacén completo» / «Una caja»), que reutiliza `box-picker.ts`;
  - interruptor «Incluir subcajas», solo con una caja;
  - progreso de fotos y botón «Imprimir».
  - La barra queda fija bajo la barra superior (`top: var(--mw-topbar-height)`), de modo que nunca la tapa la barra inferior. Tiene dos filas: en la primera, Volver, el alcance y «Cambiar caja»; en la segunda, el interruptor e Imprimir. Debajo aparece una línea con el progreso de las fotos mientras se cargan.
  - Por debajo de 600 px las filas no hacen wrap: el alcance muestra «Almacén» (el nombre accesible sigue siendo «Almacén completo») y «Cambiar caja» se reduce a su icono, con etiqueta accesible, para que la barra ocupe dos líneas compactas incluso en 320 px.
- **Documento**: en pantalla, un lienzo blanco con sombra y ancho máximo de unos 210 mm. La cabecera es un `flex` con marca a la izquierda y datos a la derecha, que en menos de 480 px se apila (marca arriba y datos debajo, alineados a la izquierda). El resumen son tres cifras. Los grupos llevan un encabezado con la ruta (`›` como separador). Las cards ocupan 2 columnas desde 720 px y 1 columna por debajo. En impresión siempre son 2 columnas.
- **Card**: foto arriba (4:3), nombre, nota destacada como chip, descripción, línea de stock y fechas, etiquetas como chips. En medicamentos se añade una tabla compacta de cajas físicas con caducidad `MM/AAAA`, nivel y estado, reutilizando la lógica de `ui/medication-expiry.ts` para «Caducado» y «Próximo a caducar».
- **Estados**:
  - carga con skeleton;
  - error de red («El informe requiere conexión» + Reintentar), distinto de un error HTTP («No se pudo generar el informe» + Reintentar);
  - 404 de caja («La caja no está disponible» + Volver);
  - alcance vacío mediante `empty-state`.
- **Formato**: fechas con `Intl.DateTimeFormat('es-ES')` y la zona horaria del dispositivo; números con `es-ES`.
- **Accesos**:
  - entrada `{ id: 'reports', label: 'Informes', icon: 'summarize', route: '/app/reports', section: 'admin', adminOnly: true }` en `navigation.ts`, entre Conflictos y Configuración;
  - botón «Generar informe» (icono `summarize`) en `box-detail.component.ts`, dentro de `@if (isAdministrator())`, tras «Imprimir etiqueta QR». El grupo de acciones ya hace wrap en móvil; se verifica que no se recorte en 320 px.

### 6. Pruebas en tres tamaños
La API simulada de `frontend/e2e/support/mock-api.ts` añade el endpoint del informe con fixtures que cubren artículos con y sin foto, un medicamento con cajas físicas y una caja vacía. El journey `frontend/e2e/journeys/reports.e2e.ts` recorre los dos accesos, el cambio de alcance, el interruptor, la espera a las fotos y la impresión, esta última con `page.emulateMedia({ media: 'print' })`. Comprueba:
- que el shell y la barra de herramientas quedan ocultos;
- que la cuadrícula tiene dos columnas;
- que no hay desplazamiento horizontal.

En escritorio se genera también `page.pdf()` como prueba de humo de paginación. `window.print` se intercepta para comprobar que se llama.

## Risks / Trade-offs

- **[Riesgo] `window.print()` irregular en iOS con la PWA instalada.** → Mitigación: verificación manual en un iPhone real, con Safari y con la PWA. Por decisión del propietario, esa verificación se hará después de entregar y cualquier problema se corregirá en un change aparte (ver tasks 4.3). En Android Chrome se verifica también de forma manual.
- **[Riesgo] Almacenes muy grandes (cientos de fotos a tamaño completo) consumen memoria y tiempo.** → Mitigación: operación solo para Administradores, descargas limitadas a 4 simultáneas, progreso visible y prueba con unos 300 artículos simulados para comprobar que la vista previa sigue respondiendo. Las miniaturas quedan como mejora futura.
- **[Riesgo] Los margin boxes de `@page` no se admiten en todos los navegadores.** → Mitigación: el pie de fecha se garantiza con un elemento fijo de impresión, y la numeración queda como mejora progresiva.
- **[Riesgo] Los estilos de impresión podrían afectar a otras pantallas.** → Mitigación: se aplican solo con la clase de `body` del informe, y una prueba comprueba que se retira al salir.
- **[Trade-off] La hora de `generated_at` es la del servidor y se muestra en la zona del dispositivo.** Es coherente con el resto de fechas de la aplicación.
- **[Riesgo] Choque con el change `transfer-box-between-warehouses`.** → Mitigación: la implementación se hará en una rama propia desde `main`, sin incluir sus archivos sin commitear. `box-detail.component.ts` y `navigation.ts` pueden necesitar un rebase trivial.

## Migration Plan

No hay migraciones de base de datos ni cambios incompatibles: el endpoint y la ruta son nuevos. El despliegue es el habitual y el rollback consiste en revertir el commit.
