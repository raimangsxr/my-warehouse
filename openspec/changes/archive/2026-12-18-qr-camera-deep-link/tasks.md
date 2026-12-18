# Tasks

## 1. Etiquetas con enlace

- [x] 1.1 Generar en `BoxLabelPrintService` la URL HTTPS absoluta de `/app/scan/:token` para etiquetas nuevas, conservando nombre y código corto; verificar con prueba unitaria que el SVG contiene esa URL y que no hay peticiones a terceros.
- [x] 1.2 Resolver el caso de origen HTTP local con aviso o bloqueo claro para uso externo y verificar el comportamiento en prueba unitaria.

## 2. Resolución y navegación

- [x] 2.1 Normalizar en `ScanComponent` tokens antiguos y URLs nuevas del mismo origen para cámara y entrada manual, rechazando destinos ajenos; verificar ambos formatos y errores con pruebas unitarias.
- [x] 2.2 Comprobar y ajustar guards y navegación de `/app/scan/:qrToken` para abrir el detalle tras login, cambiar al almacén accesible y mostrar error seguro si no hay acceso o caja; verificar con pruebas de rutas y flujo de autenticación.
- [x] 2.3 Ampliar `frontend/e2e/journeys/` para cubrir enlace externo simulado, lectura interna antigua/nueva, acceso a detalle y contenido observable en desktop, mobile y compact; verificar estos recorridos en los tres proyectos sin skips y sin controles tapados ni desbordamiento horizontal.

## 3. Integración y cierre técnico

- [x] 3.1 Ejecutar las pruebas relevantes de frontend/backend, build, Ruff, `openspec validate --all --strict` y `git diff --check` según `.github/workflows/pr-quality-gates.yml`; registrar resultados reales y revisar autorización, aislamiento, diff completo y la limitación de que la asociación PWA/navegador no se verifica con dispositivo físico.

## Registro de validación (2026-12-18)

- Frontend, Node 22.20.0: 76 archivos y 499 pruebas unitarias aprobados; release-version 12/12.
- Build de producción: aprobado. `npm run e2e` completó typecheck, build y Playwright: 410 aprobados, 28 skips de escenarios de diseño existentes condicionados por tamaño/plataforma; los recorridos nuevos de QR pasaron sin skips en escritorio 1440×900, móvil 390×844 y compacto 320×640.
- Recorridos de QR comprobados: enlace al detalle y contenido, continuidad tras login, cambio al almacén accesible, errores seguros para QR inexistente/sin acceso y lectura simulada de URL nueva junto con token antiguo manual. Se comprobó el desbordamiento horizontal en tamaños móviles.
- Backend con PostgreSQL 16 desechable: 199 pruebas aprobadas, 0 skips; 2 avisos de deprecación de dependencias. El contenedor temporal se detuvo al terminar.
- Ruff: aprobado. `openspec validate --all --strict`: 15 válidos, 0 errores. `git diff --check`: aprobado.
- Revisión técnica: no cambian API, datos ni migraciones. La resolución existente exige autorización; solo después de una respuesta autorizada se cambia el almacén, y las respuestas 403/404 no muestran datos de la caja.
- Fuera de validación automatizada según el alcance acordado: lectura física de una etiqueta y decisión del sistema operativo entre abrir la PWA instalada o el navegador.

## Workflow follow-up

- Sincronizar las delta specs y archivar el change solo tras cumplir los criterios de cierre del proyecto.
