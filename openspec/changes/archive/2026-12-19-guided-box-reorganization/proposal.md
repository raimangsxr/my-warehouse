# Proposal

## Why

Reorganizar físicamente un almacén —por ejemplo, dividir una caja que se ha llenado— obliga hoy a mover artículos uno a uno sin una guía que diga qué falta, y un error o una interrupción deja el inventario desalineado con la realidad. Hace falta un plan guiado, reanudable y seguro ante cambios concurrentes antes de poder sugerir reorganizaciones automáticamente (change `suggest-related-item-reorganization`, que se construye sobre este).

## What Changes

- Añadir un **plan de reorganización del almacén**: como máximo uno activo por almacén, compartido, y que solo un Administrador puede crear, editar, ejecutar, deshacer, cancelar y cerrar. Los Contribuidores no ven ni pueden usar estas acciones.
- Mostrar en Cajas, en escritorio y móvil, la acción «Organizar» y, si hay un plan activo, una tarjeta «Organización en curso» con progreso, «Continuar» y «Cancelar».
- Añadir «Dividir caja» desde el detalle de una caja normal: crear una caja normal hermana y elegir los artículos directos que se trasladarán; las subcajas no se mueven.
- Permitir revisar el plan: excluir artículos y cambiar destinos válidos de los pasos pendientes. La caja «Entrada de mercancías» puede ser origen pero nunca destino.
- Guiar los traslados **por grupos origen → destino**, ordenados para abrir menos cajas, con confirmación del grupo completo o de los artículos que sigan marcados, idempotencia por paso y estado «Por comprobar» si la red falla.
- Ofrecer verificación opcional del destino escaneando su QR y deshacer el último grupo confirmado mientras el plan siga activo.
- Tratar conflictos concurrentes con acciones explícitas: omitir, elegir otro destino o aceptar la ubicación actual.
- Este change no modifica `Item.physical_location`; su retirada se trata en `remove-item-physical-location`.

## Capabilities

### New Capabilities

- `box-content-organization`: planes de reorganización del almacén, división de cajas y ejecución guiada y verificable de traslados físicos confirmados por Administradores.

### Modified Capabilities

- Ninguna. Las reglas existentes de cajas, movimientos entre tipos, navegación, actividad y sincronización se conservan; los movimientos guiados las reutilizan.

## Impact

- Backend: modelos y migración reversible de plan, grupo y paso; endpoints por warehouse restringidos a Administradores para crear, consultar, editar, confirmar, deshacer, cancelar y cerrar; creación de caja hermana en la división.
- Frontend: acción Organizar y tarjeta de plan en curso en Cajas, Dividir caja en el detalle de caja, pantallas de revisión y guía con diseños para escritorio, móvil y móvil compacto, reutilizando el escáner QR.
- Pruebas: permisos por rol, aislamiento, idempotencia, concurrencia en PostgreSQL, atomicidad con actividad/sync, deshacer, y recorridos Playwright en 1440×900, 390×844 y 320×640.
- Sin cambios incompatibles de API o datos existentes ni proveedores externos.
