# Tasks

## 1. API del informe

- [x] 1.1 Mover `_stock_map` de `items.py` a `services/stock.py`, sin cambiar su comportamiento, y verificar que las suites de items y stock existentes siguen pasando.
- [x] 1.2 Crear `schemas/inventory_report.py` y `services/inventory_report.py`:
  - árbol de cajas no borradas construido en memoria, con protección contra ciclos;
  - filtrado de subárbol o contenido directo;
  - orden de español en cajas hermanas y artículos, con la caja de entrada primero;
  - items no borrados, stock agregado y cajas físicas no retiradas;
  - resumen de cajas, artículos y unidades;
  - `generated_by` con `display_name` o email.

  Verificar con pruebas unitarias de servicio el orden (mayúsculas y tildes), la profundidad, el contenido directo, la exclusión de la papelera y de las cajas físicas retiradas, y los totales.
- [x] 1.3 Añadir `GET /warehouses/{warehouse_id}/report` (`box_id`, `include_subboxes`) con `require_warehouse_administrator`, 404 para caja inexistente, borrada o de otro almacén, `Cache-Control: no-store` y un número fijo de consultas. Verificar con pytest:
  - 200 para un Administrador;
  - 403 para un Contribuidor;
  - rechazo para quien no es miembro;
  - 404 para caja de otro almacén o en la papelera;
  - ausencia de alias y favoritos en la respuesta;
  - número de consultas independiente del número de artículos.
- [x] 1.4 Ejecutar las consultas del informe en una transacción `REPEATABLE READ` de solo lectura en PostgreSQL. Verificar con una prueba de integración PostgreSQL real (`TEST_POSTGRES_URL`, sin skips) que una escritura concurrente durante la generación no produce un resumen incoherente con las cajas e items devueltos.

## 2. Servicio, ruta y accesos en el frontend

- [x] 2.1 Crear `services/report.service.ts` con tipos TypeScript alineados con el esquema y una distinción entre fallo de red y error HTTP. Verificar con una prueba de servicio los parámetros, el mapeo de errores 0/403/404/5xx y la correspondencia de campos con la respuesta del backend.
- [x] 2.2 Registrar `/app/reports` con `warehouseSelectedGuard` y `warehouseAdministratorGuard`, añadir la entrada «Informes» en `navigation.ts` (sección admin, entre Conflictos y Configuración) y «Generar informe» en `box-detail.component.ts` solo para Administradores, con `boxId` y `returnTo`. Verificar con pruebas de `routes.spec.ts`, shell y box-detail la visibilidad por rol en la barra lateral, en «Más» y en el detalle de caja, y la redirección de un Contribuidor.

## 3. Pantalla de informe y vista previa

- [x] 3.1 Añadir a `PrivateMediaDirective` el input `eager` y el evento `mediaSettled`, sin cambiar el comportamiento por defecto. Verificar con pruebas de la directiva la carga sin `IntersectionObserver`, la emisión en éxito y en error, y la ausencia de cambios en el uso actual. Nota: la directiva ya carga de inmediato si la imagen no lleva `loading="lazy"`, así que basta con no ponerlo; solo se añade `mediaSettled` (ver design.md, decisión 3).
- [x] 3.2 Extraer, si hace falta, `qrSvg` y `labelQrUrl` a un módulo compartido y verificar que las pruebas de la etiqueta QR siguen pasando.
- [x] 3.3 Implementar `reports/inventory-report.component.ts`:
  - barra de herramientas con alcance (reutilizando el box picker), «Incluir subcajas», progreso de fotos e Imprimir;
  - cabecera con marca a la izquierda y datos de generación a la derecha;
  - identificación de caja con código corto y QR, o aviso bajo HTTP;
  - resumen;
  - grupos por ruta con «Sin artículos»;
  - cards con foto 4:3, «Sin foto» o «Foto no disponible», nota destacada, descripción o «Sin descripción», stock, fechas en es-ES y etiquetas;
  - tabla de cajas físicas con estado de caducidad;
  - estados de carga, red, error, 404 y vacío;
  - query params enlazables.

  Verificar con pruebas de componente cada campo y cada ausencia (alias), los estados, el cambio de alcance y del interruptor, la activación de Imprimir tras resolverse todas las fotos, la cola de 4 descargas simultáneas y la ausencia de identificadores internos en el texto.
- [x] 3.4 Implementar los estilos de pantalla (lienzo de documento, cabecera apilada por debajo de 480 px, 2 columnas desde 720 px y 1 por debajo, barra de herramientas sticky sin quedar tapada por la barra inferior) y de impresión, ambos limitados a la clase de `body` del informe:
  - A4 con márgenes y shell y controles ocultos;
  - 2 columnas fijas;
  - `break-inside: avoid`;
  - pie de fecha repetido;
  - numeración en `@page`.

  Verificar con una prueba de componente que la clase de `body` se añade y se retira al salir.

## 4. Recorridos en escritorio y móvil

- [x] 4.1 Ampliar `e2e/support/mock-api.ts` con el endpoint del informe y fixtures (artículo con foto, artículo sin foto ni descripción, medicamento con cajas físicas caducada y disponible, caja vacía, subcajas y una foto que falla). Crear `e2e/journeys/reports.e2e.ts` para los proyectos desktop, mobile y compact, que cubra:
  - acceso desde Administración o Más;
  - informe del almacén;
  - cambio a «Una caja»;
  - acceso desde el detalle de caja y Volver;
  - el interruptor de subcajas;
  - la espera a las fotos y la llamada a `window.print`;
  - la emulación `print`, con el shell y la barra de herramientas ocultos, 2 columnas y cards sin cortes;
  - la ausencia de desplazamiento horizontal y de controles tapados;
  - la ausencia de accesos para un Contribuidor.

  Generar `page.pdf()` en escritorio. Verificar que pasa en los tres proyectos sin `skip`.
- [x] 4.2 Medir con unos 300 artículos simulados que la vista previa sigue respondiendo y que Imprimir se activa al terminar las fotos; registrar el resultado en este archivo.

  Resultado (22-12-2026, Playwright con la API simulada, 304 artículos con foto y 30 ms de latencia por foto): vista previa pintada en ~480 ms, Imprimir activo a los ~3,6 s con 4 descargas simultáneas e interacción durante la carga en menos de 200 ms, en desktop, mobile y compact.
- [x] 4.3 Verificación manual con API real:
  - imprimir y guardar como PDF en Chrome de escritorio;
  - imprimir desde Safari iOS y desde la PWA instalada en iOS;
  - imprimir desde Chrome Android.

  Si la PWA de iOS no abre el diálogo, implementar y probar el aviso para abrir el informe en Safari. Registrar los resultados y las limitaciones reales en este archivo.

  Resultados parciales (22-12-2026), con el backend FastAPI real sobre PostgreSQL local y el build de producción servido por HTTPS:
  - Chromium (motor de Chrome de escritorio): informe de caja y de almacén con la foto privada real cargada, QR generado, sin alias y `Cache-Control: private, no-store`. El PDF (`page.pdf`) sale en A4 a 2 columnas, sin página en blanco inicial ni shell, y con el pie de fecha y «Página X de Y» en cada página.
  - WebKit de Playwright (motor de Safari, sin diálogo de impresión real): mismos datos en pantalla y emulación de impresión correcta. WebKit no tiene margin boxes de `@page`, así que se usa el pie fijo alternativo. Que se repita en cada página solo puede confirmarse imprimiendo en Safari.
  - Pendiente, requiere dispositivos del propietario: el diálogo real de impresión de Chrome de escritorio, Safari iOS, la PWA instalada en iOS y Chrome Android.
  - Decisión del propietario (22-12-2026): la comprobación en dispositivos reales se hará después de entregar. Si aparece algún problema (diálogo de impresión en la PWA de iOS, pie de página en Safari) se resolverá en un change de corrección aparte. El aviso para abrir el informe en Safari no se implementa por ahora.

## 5. Integración y cierre técnico

- [x] 5.1 Ejecutar los gates aplicables de `.github/workflows/pr-quality-gates.yml`: backend, integración PostgreSQL sin skips críticos, frontend, build, Ruff, `openspec validate --all --strict` y `git diff --check`. Registrar los resultados reales y corregir los fallos propios.
- [x] 5.2 Revisar el diff completo:
  - autorización de Administrador y aislamiento de almacén;
  - media privada sin caché;
  - contratos FastAPI/TypeScript;
  - que no se incluyen cambios ajenos de `transfer-box-between-warehouses`.

  Recorrer en los tres tamaños los accesos, la vista previa, los estados y la impresión, comprobando que no hay recortes, solapamientos ni desplazamiento horizontal.

## Workflow follow-up

- Sincronizar las delta specs y archivar el change solo cuando todas las tareas y escenarios estén verificados.
