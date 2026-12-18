# Design

## Context

El shell autenticado renderiza una marca SVG en el lateral para escritorio y tablet; en teléfono muestra el selector de almacén y el indicador de sincronización, sin marca propia. `frontend/src/public/icons/icon-192x192.png` es el icono regular del manifiesto y Angular lo sirve desde `/icons/`. `PwaService.currentVersionLabel` ya expone la versión que se está ejecutando, separada de `latestVersionLabel`. Véase [proposal.md](proposal.md) para la motivación y las delta specs para el contrato.

## Goals / Non-Goals

**Goals:**

- Reutilizar la identidad visual PWA existente en el shell autenticado, incluida la vista de teléfono.
- Mostrar junto a la marca una etiqueta compacta de la versión frontend activa.
- Mantener visibles el selector de almacén y el estado de sincronización en el toolbar móvil.

**Non-Goals:**

- Cambiar los iconos del manifiesto, favicon o icono de Apple, que ya se generan desde la identidad PWA.
- Cambiar el versionado de build, la detección de actualizaciones o la información ya disponible en Perfil.

## Decisions

1. **Reutilizar `/icons/icon-192x192.png` en el shell.** Es el asset regular de 192 px declarado por el manifiesto, así el shell y la PWA comparten la misma ilustración. Se mantiene la variante regular, no la máscara adaptada a lanzadores. Alternativa considerada: conservar el SVG o dibujar una variante simplificada; eso mantendría dos marcas distintas.
2. **Leer `PwaService.currentVersionLabel` y mostrar `Versión {version}` junto a la marca.** La etiqueta corresponde al código que el navegador está ejecutando. Una versión detectada pero pendiente permanece en `latestVersionLabel` y no sustituye la versión actual hasta aplicar la actualización. Alternativa considerada: leer solo `APP_VERSION`; eso no reflejaría el estado del Service Worker durante una actualización.
3. **Adaptar la marca al shell existente por breakpoint.** Escritorio y tablet conservan el bloque lateral, con la versión en tamaño secundario bajo el icono; teléfono muestra una marca compacta en el toolbar con la versión visible bajo o junto al icono. El app name se conserva donde el espacio lo permita y la etiqueta móvil debe ceder espacio antes que el selector de almacén o el indicador de sincronización.

## Risks / Trade-offs

- **El toolbar móvil tiene poco espacio horizontal.** Usar icono y versión en una marca compacta, aplicar truncado solo al nombre de marca y comprobar el ancho mínimo evita ocultar controles operativos.
- **La imagen PWA incluye fondo y composición propios.** A tamaño de marca puede tener menos detalle que el SVG actual; usar el asset regular a resolución 192 px y su proporción original conserva la ilustración reconocible.

## Migration Plan

No requiere migración de datos ni cambio de despliegue. El rollback consiste en restaurar el SVG del shell y retirar la etiqueta visual de versión; los assets y el formato de release no cambian.
