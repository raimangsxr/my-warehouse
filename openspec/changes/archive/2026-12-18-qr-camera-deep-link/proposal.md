# Proposal

## Why

Las etiquetas QR actuales codifican solo un token: la cámara del teléfono no lo reconoce como enlace y obliga a abrir antes la aplicación. Una etiqueta nueva debe llevar directamente al detalle de la caja para consultar su contenido con un único escaneo externo.

## What Changes

- Las etiquetas imprimibles nuevas codifican una URL HTTPS del mismo origen que abre la ruta de resolución de la caja; el nombre y código corto siguen visibles.
- El enlace resuelve la caja con autorización, selecciona su almacén accesible y abre el detalle, también tras iniciar sesión si es necesario.
- El escáner dentro de la aplicación sigue aceptando tokens de etiquetas antiguas y acepta las URLs nuevas, manteniendo su tarjeta de resultado y acciones.
- La PWA instalada recibe el enlace cuando el sistema operativo y la elección de enlaces del usuario lo permiten; en los demás casos se abre la misma aplicación web en el navegador.
- Los QR antiguos permanecen utilizables dentro de la aplicación, pero es necesario reimprimir una etiqueta para que la cámara externa pueda abrirla.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `search-and-qr`: formato de enlace, resolución externa, compatibilidad del escáner interno y continuidad del destino.
- `boxes-and-items`: contenido del QR de la etiqueta imprimible.

## Impact

Frontend Angular: impresión de etiquetas, normalización de lecturas QR, navegación y guards de autenticación/almacén, manifest PWA si hace falta ajustar su alcance. API existente de resolución de cajas; no se prevé cambiar su contrato ni datos persistidos. Pruebas unitarias y recorridos Playwright de escritorio, móvil y móvil compacto. La asociación de enlaces entre el sistema operativo, la PWA instalada y el navegador depende de la plataforma y queda fuera de la validación automatizada; no se requiere un teléfono físico para cerrar este change.
