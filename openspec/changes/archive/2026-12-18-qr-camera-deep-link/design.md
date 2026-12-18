# Design

## Context

Véase `proposal.md`. `BoxLabelPrintService` codifica hoy `qr_token` sin URL. `ScanComponent` distingue lectura interna (tarjeta) de enlace de ruta (navegación directa), y `/app/scan/:qrToken` ya existe. El manifest tiene `scope: /` y `display: standalone`. La API resuelve el token con control de acceso; no hace falta usar IDs de caja públicos en la etiqueta.

## Goals / Non-Goals

**Goals:** conservar la resolución autenticada existente, evitar que un QR nuevo revele datos sin permiso y mantener el flujo de escaneo interno en todos los tamaños.

**Non-Goals:** convertir etiquetas ya impresas en enlaces, crear una app nativa o forzar desde JavaScript la elección de ventana PWA del sistema operativo.

## Decisions

1. **URL del QR.** Generar en el cliente una URL absoluta del origen de la aplicación a `/app/scan/<token codificado>`, usando HTTPS en el despliegue. Esta ruta reutiliza la resolución autorizada y abre el detalle; evita codificar un ID que no resuelve el almacén activo. Comprobar que el origen de impresión es HTTPS antes de imprimir una etiqueta destinada a uso externo, con un mensaje visible si no lo es. No usar redirecciones externas ni un servicio QR.
2. **Lectura dentro de la aplicación.** Normalizar solo URLs HTTPS del mismo origen con la ruta exacta de enlace QR, extrayendo y decodificando el token una vez. Mantener el token simple como entrada admitida. Rechazar URLs de otro origen o con rutas no previstas sin seguirlas. Aplicar la misma validación a la entrada manual cuando reciba una URL.
3. **Resolución y acceso.** Conservar la API de búsqueda por identificador y la selección del almacén autorizado antes de navegar a `/app/boxes/:id`. Revisar guards para que el enlace sobreviva al login incluso si aún no hay almacén seleccionado. Mostrar error accesible para token inválido, caja borrada o acceso denegado en la ruta de escaneo sin exponer datos de la caja.
4. **PWA y plataformas.** La URL queda dentro del `scope` actual y debe funcionar en el navegador. Playwright verifica el deep link y el detalle en el navegador; el sistema operativo decide si abre la PWA instalada conforme a su asociación y a la elección del usuario. Esa preferencia y la apertura desde la cámara externa dependen de la plataforma y quedan fuera de la validación automatizada; no se exige un teléfono físico.

## Risks / Trade-offs

- [El origen local HTTP genera un QR inutilizable fuera del equipo] → bloquear o advertir claramente la impresión para uso externo; pruebas con origen HTTPS representativo.
- [Una URL más larga produce QR más denso] → verificar el contenido QR generado, el SVG de impresión y la presentación en los tres tamaños Playwright; la lectura física de una etiqueta no forma parte del cierre.
- [Un token queda visible en la URL o el historial] → tratarlo como identificador, no credencial; mantener autorización del backend y evitar filtración a terceros.
- [La cámara puede abrir la PWA o el navegador según el dispositivo] → conservar el destino exacto; el sistema y la preferencia del usuario gobiernan la asociación, que no se valida con hardware en este change.

## Migration Plan

Publicar la lectura de ambos formatos junto con la impresión nueva. Los QR antiguos siguen operativos dentro de Escanear; reimprimir progresivamente las etiquetas que necesiten apertura por cámara externa. Si se revierte, las URLs ya impresas seguirán usando la ruta de resolución existente, aunque el escáner interno anterior no leerá su contenido como token.
