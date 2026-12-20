# Proposal

## Why

Algunas fotos de artículos parecen perder la parte inferior en las miniaturas. La presentación debe tener un encuadre vertical centrado y verificable en lista, tarjetas y detalle, tanto en escritorio como en móvil.

## What Changes

- Precisar el comportamiento de encuadre de las miniaturas: cuando la foto exceda el marco, recortar simétricamente arriba y abajo (o a izquierda y derecha según su proporción), con el centro de la imagen en el centro del marco.
- Revisar las superficies de lista de escritorio, tarjetas, filas móviles y detalle del artículo; mantener visible la imagen completa en las vistas de detalle que ya la contienen, salvo que el diagnóstico visual demuestre un defecto concreto de posicionamiento.
- Añadir una regresión visual o geométrica con foto de proporción vertical marcada en los tres tamaños Playwright, incluyendo acceso y resultado observable.

## Capabilities

### New Capabilities

Ninguna.

### Modified Capabilities

- `boxes-and-items`: definir el encuadre de las fotos de artículo en miniaturas y su presentación en el detalle.

## Impact

Componentes Angular de inventario y recorridos Playwright. No se prevén cambios de API, datos, almacenamiento ni permisos. La subida actual conserva los bytes originales; el diagnóstico debe comprobar si la orientación del archivo o el layout explican el síntoma antes de ajustar CSS.
