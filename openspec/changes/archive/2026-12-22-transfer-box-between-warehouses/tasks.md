# Tasks

## 1. Inventario y modelo

- [x] 1.1 Inventariar y documentar en el change las referencias a caja, artículo y warehouse (actividad, sync, conflictos, comandos procesados, stock, medicamentos y entregas de aviso, favoritos, tombstones, intake, reorganización, media, exportación), las rutas de foto y variantes compartidas y el mecanismo de trabajos en segundo plano disponible; verificar que el mapa cubre todas las tablas y rutas antes de cambiar datos.
- [x] 1.2 Añadir `box_transfers` con estados, contadores, error, solicitante y clave idempotente, y marcadores internos mínimos de elementos trasladados en origen para comandos tardíos, más migración; verificar restricciones, privacidad y migración con integración PostgreSQL.

## 2. Revisión, confirmación y ejecución

- [x] 2.1 Implementar la revisión (destinos de Administradora, recuentos, nombres repetidos, lotes y borradores a eliminar, bloqueos de entrada, plan de reorganización, traslado solapado y huella); verificar permisos, aislamiento y bloqueos con pruebas backend.
- [x] 2.2 Implementar la confirmación con huella e idempotencia y una guardia transaccional compartida con todas las escrituras relevantes, incluidas rutas de sync, para establecer el solo lectura y devolver 409 sin carreras; verificar escrituras iniciadas antes y después de confirmar, reintentos, traslados solapados y revisión obsoleta con integración PostgreSQL.
- [x] 2.3 Implementar el worker: preparación y verificación de fotos con progreso, separación de rutas compartidas, commit transaccional de cajas, artículos y dependientes (historial, papelera, favoritos de miembros del destino, eliminación de lotes y borradores solo al completar, raíz sin padre, `photo_url`), cuarentena y limpieza recuperable, fallo y reanudación. Verificar integridad, que ninguna fila trasladada conserva el origen, lotes intactos y bloqueo liberado tras fallo, privacidad de media aun con bytes antiguos, copia compartida, rollback, limpieza posterior al commit y reinicio con integración PostgreSQL y media, incluido un subárbol grande con tiempo medido.

## 3. Acceso, sync y actividad

- [x] 3.1 Resolver QR, código corto, enlace y escaneados recientes por pertenencia actual con el mensaje de acceso; conservar 409 para códigos cortos ambiguos y comprobar la referencia vigente del artículo antes de servir su foto. Verificar con pruebas backend y de componente, incluidas URL antigua y ruta compartida.
- [x] 3.2 Publicar bajas `transferred_out` y altas, convertir comandos offline sobre elementos trasladados en conflicto identificable por marcador interno y solo descartable en interfaz y API, y retirar elementos en el cliente; verificar paginación, comando tardío, rechazo de `keep_client` sin cierre del conflicto, ausencia de recreación y estado tras reconexión con pruebas de integración y de servicio.
- [x] 3.3 Registrar eventos de origen y destino y trasladar el historial; verificar actividad y exportación de ambos almacenes.

## 4. Interfaz

- [x] 4.1 Añadir «Mover a otro almacén» en el detalle de caja (visible solo con rol doble), la revisión con avisos y bloqueos, la confirmación y los estados de carga, error, sin conexión y éxito; verificar el recorrido completo con ratón, teclado y tacto en Playwright de escritorio, móvil y móvil compacto.
- [x] 4.2 Mostrar el progreso en origen (detalle y fila, solo lectura) y en destino (entrada provisional), el error con Reintentar/Descartar y el aviso de fin; verificar en Playwright en los tres tamaños, con la API simulada para las fases y una verificación de integración del progreso real.
- [x] 4.3 Mostrar el mensaje de acceso al escanear o abrir una caja trasladada sin membresía, el aviso de código corto ambiguo y el conflicto solo descartable en Conflictos; verificar en Playwright en los tres tamaños.

## 5. Integración y cierre técnico

- [x] 5.1 Ejecutar las suites específicas y los gates aplicables de `.github/workflows/pr-quality-gates.yml` (backend, integración PostgreSQL sin skips críticos, frontend, build, Ruff, `openspec validate --all --strict` y `git diff --check`); registrar resultados reales y corregir fallos propios.
- [x] 5.2 Revisar el diff completo (autorización en ambos almacenes, aislamiento, transacciones, idempotencia, media, migración y compatibilidad) y recorrer en los tres proyectos Playwright: traslado, progreso en origen y destino, error, acceso por QR y conflicto; verificar ausencia de recortes, solapamientos, scroll horizontal y controles tapados.

## Workflow follow-up

- Sincronizar las delta specs y archivar el change solo cuando todas las tareas y escenarios estén verificados.
- Seguir el flujo de PR y quality gates indicado en AGENTS.md cuando se solicite aplicar el change aprobado.
