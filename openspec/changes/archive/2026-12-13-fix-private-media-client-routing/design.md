# Design

## Context

Ver proposal.md y las delta specs. La API solo entrega binarios privados mediante `/api/private-media/{warehouse_id}/...`; el navegador observado siguió haciendo `fetch` a `/media/...` y recibió `404`. El código fuente ya centraliza la conversión en `PrivateMediaDirective`, y su prueba unitaria espera la ruta privada. La release workflow construye ambas imágenes con el tag de release, pero `ngsw-config.json` conserva `appData.version` estático y los manifiestos locales muestran `0.3.4`, mientras el manifiesto leído en el navegador informa `0.3.5`.

## Goals / Non-Goals

**Goals:**

- Mantener una única traducción de URLs privadas en la directiva compartida y comprobarla en las vistas reales y en el artefacto de producción.
- Generar la versión de interfaz y `appData.version` desde el mismo tag de release.
- Promover frontend y backend como una pareja compatible con la ruta privada, y reflejar sus referencias de imagen en los manifiestos de despliegue.

**Non-Goals:**

- Volver a servir binarios de warehouse por `/media` sin autenticación.
- Migrar fotos o reescribir las URLs históricas almacenadas.
- Cambiar la autorización de membresía, el almacenamiento o la política de caché privada.
- Activar automáticamente una versión PWA mientras una persona está usando la aplicación.

## Decisions

1. **Conservar `/media` solo como identificador persistido.** La directiva traduce URLs históricas propias del warehouse a `/api/private-media/...` usando `HttpClient`, la sesión vigente y URLs `blob:` revocables. Las URLs de otros orígenes permanecen intactas. No se añade una ruta pública de compatibilidad porque volvería a exponer las fotos fuera de la comprobación de membresía.

2. **Validar el comportamiento de las vistas y del bundle publicado.** La prueba actual de la directiva cubre la traducción aislada, pero no detecta que el cliente servido pueda seguir emitiendo `/media/...`. Añadir regresiones en las vistas de inventario y una comprobación del build de producción que demuestre que la ruta compilada usa `/api/private-media` y que una URL externa sigue cargándose desde su origen.

3. **Inyectar una única versión de release en el bundle y el Service Worker.** Usar el tag que ya recibe el build frontend para establecer tanto `APP_VERSION` como `ngsw.json` `appData.version`; validar que coinciden después del build. Alternativa descartada: conservar `appData.version` fijo, porque puede anunciar una versión distinta del bundle y confundir la actualización de clientes PWA.

4. **Preparar imágenes compatibles desde la misma release.** Mantener el flujo que construye y etiqueta ambas imágenes desde el mismo commit; el bump de manifiestos debe conservar el tag de release sin normalizarlo y aplicarlo a frontend, backend y job de migración. Los manifiestos locales quedan alineados al tag `0.3.5`, que incluye la solución en el código actual. La publicación del tag y su aplicación en el repositorio externo de despliegue ocurren mediante el flujo de release después del PR; este change no crea una release ni despliega. No se cambia el contrato de rollback: frontend y backend se revierten juntos a una release que soporte media privada. No se restaura la ruta pública antigua para ocultar el desajuste.

## Risks / Trade-offs

- [Las pruebas unitarias pasan aunque el bundle distribuido no incluya la ruta corregida] → validar también el build de producción y una vista real de artículo.
- [Una pestaña que conserva un cliente anterior puede seguir solicitando `/media` hasta aplicar una actualización] → comprobar el estado de versión PWA y documentar el paso de recarga/actualización tras el despliegue.
- [Manifiestos de distintos repositorios pueden quedar en tags diferentes] → revisar juntos los tags de frontend, backend y migración antes de cerrar la release.

## Migration Plan

Configurar los manifiestos con el tag común `0.3.5`; comprobar localmente que la build de producción incorpora el mismo valor en `APP_VERSION` y `appData.version`, y que una foto histórica se entrega mediante la ruta privada. Al publicar la release `0.3.5`, el flujo construye ambas imágenes con ese tag y el workflow de bump traslada el mismo valor a frontend, backend y migración en el repositorio externo. La publicación y el despliegue quedan para ese flujo posterior al PR. Para volver atrás, aplicar juntos los tags de una release compatible con media privada. Las URLs y archivos existentes no requieren migración.
