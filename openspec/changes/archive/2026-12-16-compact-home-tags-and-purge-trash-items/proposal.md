# Proposal

## Why

La nube de etiquetas de Inicio puede ocupar muchas filas y desplazar el inventario fuera de la vista. La papelera permite restaurar artículos, pero no ofrece a los administradores una forma de eliminarlos definitivamente.

## What Changes

- Limitar la nube visible en escritorio a dos filas, con un control `+N` que abre las etiquetas restantes en un popup compacto; mantener la hoja completa en móvil.
- Permitir al administrador eliminar definitivamente uno o varios artículos que ya están en la papelera, tras una confirmación irreversible.
- Rechazar la operación para contribuyentes, artículos activos y artículos de otro almacén; conservar la integridad de las referencias y la sincronización.
- Mantener la eliminación permanente de cajas fuera de este change.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `search-and-qr`: límite visual de la nube de etiquetas en Inicio y acceso a las etiquetas ocultas.
- `admin-settings-and-activity`: borrado definitivo de artículos de la papelera reservado a administradores.

## Impact

Frontend de Inicio y Papelera, API de artículos, almacenamiento de fotos, relaciones de inventario, registro de sincronización, pruebas de frontend/backend y delta specs de las dos capacidades.
