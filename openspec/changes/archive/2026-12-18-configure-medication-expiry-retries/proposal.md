# Proposal

## Why

Los avisos de caducidad dejan de reintentarse ante un timeout o desconexión SMTP, mientras otros errores se reintentan sin límite. El propietario acepta un posible duplicado tras una excepción y quiere un límite de intentos configurable.

## What Changes

- Reintentar automáticamente cualquier excepción del envío SMTP en ejecuciones posteriores, registrando el fallo sin secretos ni contenido del mensaje.
- Limitar los intentos por destinatario, almacén y periodo mensual; valor inicial de 3, configurable por los administradores del almacén.
- Dejar de reintentar al alcanzar el límite y mostrar el fallo agotado en Configuración.
- Conservar la prevención de duplicados para entregas registradas como exitosas y la comprobación de membresía vigente antes de cada intento.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `medication-expiry-notifications`: política de reintentos, límite configurable y visibilidad del agotamiento.

## Impact

Configuración y entregas de avisos en PostgreSQL, servicio y pruebas SMTP, contrato de settings y pantalla Angular de Configuración. El CronJob conserva su periodicidad; no se añaden envíos inmediatos.
