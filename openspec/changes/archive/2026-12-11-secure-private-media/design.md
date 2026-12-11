# Design

## Context

Ver proposal.md. `StaticFiles` sirve `/media` sin identidad, mientras los metadatos de fotos están en URLs almacenadas en artículos y drafts. La aplicación carga imágenes mediante `<img src>` y el Service Worker cachea `/media/**`.

## Goals / Non-Goals

**Goals:** mantener los archivos y las URLs persistidas como identificadores, comprobar membresía al entregar cada binario y acotar memoria de subida.

**Non-Goals:** cambiar almacenamiento, rediseñar intake o introducir una CDN.

## Decisions

1. Eliminar la entrega pública de `/media/**` y servir los binarios por `/api/private-media/{warehouse_id}/{path}` con autenticación, membresía, validación de estructura y resolución de ruta segura. La ruta identifica un archivo exclusivamente dentro del warehouse indicado. El cliente obtendrá el binario autenticado y construirá una URL de objeto de vida corta para `<img>`, revocada al salir de vista o cambiar de warehouse. Alternativa: URL firmadas temporales; se descarta porque añadirían gestión de firma y seguirían siendo accesibles hasta caducar tras retirar la membresía.
2. Conservar las rutas persistidas `/media/{warehouse_id}/...` como identificador de recurso. El cliente traduce estas rutas a `/api/private-media/**`; `/media/**` ya no sirve archivos. Esto evita que un Service Worker antiguo con el grupo `media` intercepte solicitudes privadas. Alternativa: migrar todas las URLs almacenadas; aumenta riesgo de datos y no es necesario.
3. Quitar `/media/**` de `dataGroups`, excluir `/api/private-media/**` de cualquier estrategia de caché y purgar las caches antiguas del grupo `media` al iniciar la PWA. El backend usa `Cache-Control: no-store, private` para todas las respuestas de media, incluidos errores. Alternativa: TTL corto; no cumple revocación al retirar membresía.
4. Leer subidas en bloques hasta superar 10 MiB y limpiar cualquier temporal. Alternativa: leer todo y comprobar al final; conserva el consumo no acotado actual.

## Risks / Trade-offs

- [Solicitudes de imagen con más trabajo y cambio en `src`] → servicio de media reutilizable y pruebas de lista, detalle e intake.
- [Cache de versiones anteriores contiene fotos] → purga de grupo `media` en actualización y prueba en navegador real.
- [URLs externas permitidas como `photo_url`] → mantenerlas funcionando; la privacidad de esas URLs ajenas queda fuera de este change.

## Migration Plan

Implementar backend y cliente en un release coordinado, mantener paths históricos y verificar fotos previas. En rollback, restaurar la versión anterior del cliente y backend como conjunto; las fotos no se migran.
