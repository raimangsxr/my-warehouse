# Proposal

## Why

AUD-001: el backend publica las fotos de warehouses por `/media` sin comprobar membresía, y la PWA puede mantener copias en cache tras retirar a un miembro. AUD-006: la subida individual lee el archivo completo antes de aplicar el límite de 10 MiB.

## What Changes

- Exigir autenticación y membresía vigente al entregar media privada de un warehouse, incluidas fotos temporales de intake.
- Evitar que el Service Worker almacene media privada y mantener las URLs persistidas como identificadores y trasladar las solicitudes a una ruta API autenticada.
- Rechazar subidas que superen 10 MiB durante la lectura, con consumo acotado.
- **BREAKING:** `/media/**` deja de servir binarios incluso con credenciales; el cliente conserva esas URLs como identificadores y solicita las fotos mediante la API autenticada.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `boxes-and-items`: acceso autorizado a fotos y límite efectivo de subida.
- `pwa-and-mobile-ux`: excluir respuestas privadas de media de la cache PWA.

## Impact

`backend/app/main.py`, API de media y fotos, cliente que renderiza fotos, configuración Service Worker, pruebas backend/frontend. No requiere cambiar Kubernetes en esta fase de planificación; la futura implementación debe considerar su ruta `/media`.

## Out of Scope

No se cambia el proveedor de almacenamiento ni se migran binarios históricos.
