# Tasks

## 1. Marca responsive del shell

- [x] 1.1 Sustituir la marca SVG del shell por el icono regular PWA y añadir la marca compacta al toolbar de teléfono; verificar que el asset `/icons/icon-192x192.png` se sirve y que el selector de almacén y la sincronización siguen visibles.
- [x] 1.2 Añadir regresiones de `ShellComponent` para la marca en escritorio, tablet y teléfono; verificar que las pruebas del componente pasan.

## 2. Versión frontend activa

- [x] 2.1 Mostrar `Versión {version}` junto al icono usando `PwaService.currentVersionLabel`; verificar los formatos `dev` y de release en los breakpoints soportados.
- [x] 2.2 Añadir regresiones para la versión activa y una actualización pendiente; con `current=1.2.3` y `latest=1.2.4`, verificar que el shell muestra `Versión 1.2.3` hasta aplicar la actualización y que las pruebas pasan.

## 3. Integración

- [x] 3.1 Ejecutar las pruebas frontend y el build de producción; verificar en los escenarios de aceptación que el icono PWA y la versión se leen en escritorio, tablet y teléfono sin tapar controles del toolbar.
- [x] 3.2 Ejecutar `openspec validate --all --strict` y `git diff --check`; verificar que el change y el diff quedan limpios.
