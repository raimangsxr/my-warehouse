# Design

## Context

Ver proposal.md. El cliente encola comandos de stock/favoritos en Home y detalle. `push` y `pull` requieren Administrador; Settings, única vista con «Forzar sync», también está protegida por guard de Administrador.

## Goals / Non-Goals

**Goals:** habilitar solo la cola limitada para miembros, conservar límites administrativos y evitar falsos éxitos ante HTTP.

**Non-Goals:** dar a Contribuidores acceso a conflictos, pull completo o nuevas operaciones offline.

## Decisions

1. En `push`, verificar membresía y permitir a Contribuidores solo lotes donde todos los tipos son `stock.adjust`, `item.favorite` o `item.unfavorite`. Validar todo el lote antes de aplicar el primero. Administradores conservan los tipos existentes. Alternativa: permitir cualquier comando por ser miembro; descartada por ampliación de permisos fuera de la spec.
2. Separar `push` de `pull` en el flujo cliente de Contribuidor. La acción manual accesible a miembros enviará cola y procesará resultados, sin llamar al `pull` reservado a Administradores. Alternativa: habilitar `pull` completo; sus payloads podrían exponer información no necesaria.
3. Centralizar la clasificación de errores en una utilidad compartida por Home y detalle: solo fallo de red sin respuesta (`HttpErrorResponse.status === 0`) activa encolado. Alternativa: tratar cualquier 5xx como offline; puede repetir operaciones aceptadas parcialmente y ocultar errores de servidor.

## Risks / Trade-offs

- [Respuesta perdida después de aplicar comando] → el `command_id` debe sobrevivir a reintentos y la deduplicación del servidor sigue siendo obligatoria.
- [Cola antigua contiene tipos no permitidos] → mostrar error y conservarlos para revisión, sin descartarlos silenciosamente.
- [Cambio de membresía] → reevaluar rol en cada push; no confiar en el rol almacenado en el cliente.
