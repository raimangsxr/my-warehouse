# Tasks

## 1. Diagnóstico y miniaturas

- [x] 1.1 Reproducir el recorte con una foto vertical marcada arriba, centro y abajo en lista y tarjetas de escritorio y filas móviles; registrar captura, proporciones, orientación y estilos calculados para identificar la causa.
- [x] 1.2 Corregir el encuadre de las superficies afectadas de lista, tarjetas y fila móvil; verificar con la foto marcada que el recorte sea simétrico y que la interacción de la foto siga funcionando.
- [x] 1.3 Ampliar los recorridos Playwright de inventario y cajas para acceder a las miniaturas y comprobar su resultado visual o geométrico en desktop, mobile y compact; verificar que los tres proyectos pasan.

### Resultado 1.1

- Fixture SVG marcado de 100×200 px, orientación vertical y sin metadatos EXIF. La prueba adjunta captura del marco y JSON de geometría para cada superficie en `frontend/e2e/test-results`.
- En escritorio, lista y tarjetas usan `object-fit: cover` y `object-position: 50% 50%`, pero `min-height: auto` deja la imagen más alta que el marco: lista 44×44 frente a 44×88, tarjetas 270×202,5 frente a 270×540. El recorte efectivo es 0 px arriba y 100–125 px abajo (medido en píxeles de origen).
- En móvil normal, la fila mide 52×52 y la imagen 52×104; en compacto, 44×44 frente a 44×88. En ambos se pierden 100 px de origen por abajo.
- El detalle repite el exceso: escritorio 366×274,5 frente a 366×732; móvil 358×268,5 frente a 358×716; compacto 288×216 frente a 288×576. La vista rápida usa `contain` y conserva ambos extremos.

### Resultado 1.2

- Las imágenes de lista, tarjeta y fila ahora declaran `min-width: 0`, `min-height: 0` y `object-position: center center`; el panel y la vista rápida de detalle declaran también posición centrada.
- El marco y el elemento de imagen ya coinciden en los tres tamaños. En miniaturas cuadradas `cover` recorta 50 px de origen por arriba y abajo; en tarjetas recorta 62,5 px por cada extremo. El detalle conserva recorte 0 px y la vista rápida mantiene ambos extremos.
- La prueba con imagen marcada confirmó la apertura de la vista rápida con ratón, teclado y tacto según el perfil; los controles de cierre siguen visibles.

## 2. Detalle del artículo

- [x] 2.1 Reproducir y, si procede, corregir el posicionamiento en el panel de detalle y la vista rápida; verificar que los extremos de la imagen marcada siguen visibles al abrirlos con ratón, teclado y tacto según el dispositivo.
- [x] 2.2 Ampliar los recorridos Playwright para abrir y cerrar ambos detalles en los tres tamaños, comprobar la foto completa y centrada, controles visibles y ausencia de desbordamiento horizontal; verificar que pasan los tres proyectos.

### Resultado 2.1

- El panel de detalle tenía el mismo desbordamiento vertical del elemento de grid y recortaba solo el extremo inferior; `min-height: 0` deja ahora la imagen dentro del marco `contain` y centrada.
- La vista rápida ya ajustaba la imagen completa con `contain`; se explicitó `object-position: center center`. Las capturas muestran TOP, CENTER y BOTTOM en panel y vista rápida.
- Se abrió con ratón y teclado en escritorio, y con tacto en móvil y compacto. El detalle y la vista rápida se cerraron con sus controles accesibles y sin desbordamiento horizontal.

## 3. Integración

- [x] 3.1 Revisar el diff, ejecutar pruebas frontend relevantes, build, Ruff y `openspec validate --all --strict` y `git diff --check`; registrar resultados reales y cualquier limitación antes del cierre.

### Resultado 3.1

- `npm --prefix frontend run e2e`: typecheck y build correctos; 443 pruebas pasan y 28 pruebas existentes se omiten por condiciones de dispositivo. Los 9 casos nuevos pasan en desktop, mobile y compact, sin `skip`.
- `npm --prefix frontend run test -- --configuration=ci`: 539 pruebas pasan. `npm --prefix frontend run test:release-version`: 12 pasan.
- `pytest backend/tests` con Python 3.12.13 y PostgreSQL 16 desechable: 239 pasan, sin skips; aparecen 2 avisos de deprecación de dependencias/SQLite.
- `ruff check backend`, `openspec validate --all --strict` (16 elementos) y `git diff --check`: pasan.

## Workflow follow-up

- Sincronizar la delta spec y archivar el change tras cumplir las pruebas y la revisión requeridas por el proyecto.
