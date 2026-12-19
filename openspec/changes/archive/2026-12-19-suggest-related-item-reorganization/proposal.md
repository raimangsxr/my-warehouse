# Proposal

## Why

Los artículos que sirven para una misma tarea acaban dispersos entre varias cajas y obligan a abrir varias para reunirlos. Con la reorganización guiada (change `guided-box-reorganization`) ya es posible ejecutar traslados de forma segura; falta ayudar al Administrador a descubrir qué agrupar mediante sugerencias comprensibles.

## What Changes

- Al pulsar «Organizar» en Cajas, mostrar a los Administradores hasta 10 sugerencias de agrupación de artículos normales relacionados, junto a la opción de dividir una caja.
- Calcular las sugerencias de forma determinista con nombre, alias, descripción y etiquetas, más un vocabulario curado de tareas; la ubicación de la caja actúa solo como señal débil. Nunca se afirma conocer el uso real.
- Mostrar en cada sugerencia artículos, cajas actuales, caja de destino propuesta, motivos, confianza «Alta» o «Media» y esfuerzo estimado (traslados y cajas que abrir); como máximo 30 artículos por sugerencia.
- Permitir excluir artículos y elegir otro destino antes de aceptar. Aceptar crea el plan de reorganización del almacén de `guided-box-reorganization`, que se ejecuta con su guía.
- Si ya hay un plan activo, ofrecer continuarlo en lugar de crear otro; si no hay señales suficientes, explicar por qué y ofrecer «Dividir caja».

## Capabilities

### New Capabilities

- Ninguna.

### Modified Capabilities

- `box-content-organization` (creada por `guided-box-reorganization`): se añaden las sugerencias de afinidad revisables que alimentan un plan de reorganización.

## Impact

- Backend: servicio determinista de afinidad con índice de términos y vocabulario versionado, endpoint de sugerencias por warehouse restringido a Administradores y creación del plan desde una sugerencia aceptada.
- Frontend: pantalla de sugerencias en el flujo Organizar con diseños de escritorio, móvil y móvil compacto.
- Pruebas: relevancia y estabilidad con fixtures, límites, aislamiento y permisos, benchmark de 5.000 artículos y recorridos Playwright en 1440×900, 390×844 y 320×640.
- Dependencia: requiere `guided-box-reorganization` implementado y archivado. No usa `Item.physical_location`, que retira `remove-item-physical-location`. Sin proveedor de IA ni cambios incompatibles de API o datos.
