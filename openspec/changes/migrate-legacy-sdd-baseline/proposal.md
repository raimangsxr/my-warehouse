# Baseline documental SDD en OpenSpec 2.3

## Why

Este change consolida diez capacidades de my-warehouse en un baseline verificable y trazable. OpenSpec 2.3 es la única metodología SDD vigente. El SDD anterior y sus archivos se conservan como respaldo histórico: su eliminación de `specs/` y `AGENTS.md` del checkout fue intencionada.

Los documentos históricos identifican el flujo anterior como Spec Kit. Esa mención describe la procedencia del material, no una metodología, integración o regla activa.

## What Changes

- Mantener las diez capacidades descritas en las delta specs de este change y trazar sus requisitos a los documentos y expedientes del backup.
- Usar el schema estándar `spec-driven` de OpenSpec 2.3 y sus workflows oficiales de propose, apply y archive.
- Dar soporte a Codex, Claude Code, Cursor y OpenCode mediante las skills oficiales instaladas en el árbol compartido del proyecto.
- Registrar la verificación estática de las integraciones por separado de las pruebas de invocación dentro de cada aplicación.
- Conservar los checks necesarios de CI, cobertura, seguridad/autorización y aprobación humana; no añadir gobernanza personalizada ni hooks.
- Sincronizar y archivar el baseline solo después de resolver los riesgos pendientes y obtener revisión humana.

## Capabilities

### New Capabilities

- `identity-and-profile`: autenticación, preferencias de sesión y perfil.
- `warehouse-lifecycle`: selección, creación, predeterminado y borrado.
- `memberships-and-invitations`: roles y control de miembros/invitados.
- `boxes-and-items`: cajas, artículos, stock y favoritos.
- `search-and-qr`: búsqueda, tags y escaneo de cajas.
- `ai-and-intake`: fotos, drafts, enriquecimiento y lotes.
- `offline-and-sync`: límites offline, cola y sincronización manual.
- `admin-settings-and-activity`: ajustes, correo, export/import y actividad.
- `pwa-and-mobile-ux`: PWA, actualización y UX móvil.
- `runtime-and-release`: compose, despliegue y release de imágenes.

## Impact

- No implica cambios en `backend/`, `frontend/` o `deploy/` dentro de este change.
- `openspec/config.yaml` conserva únicamente `schema: spec-driven`; no define contexto, reglas, operaciones ni lifecycle actions personalizados.
- Las integraciones OpenSpec 2.3 están verificadas estáticamente en disco. La carga e invocación en las interfaces de los cuatro agentes requiere una comprobación runtime separada.
- Los nombres de rutas `specs/...` usados en el diseño son referencias históricas del backup; no describen archivos activos del checkout.
- La aprobación humana y los checks de CI, cobertura y seguridad siguen siendo requisitos para aceptar y archivar el baseline.

## Non-Goals

- No usar Orca, Spec Kit ni gobernanza personalizada como parte del flujo vigente.
- No convertir los once expedientes históricos en once changes OpenSpec activos.
- No implementar funcionalidades de producto ni modificar las especificaciones durante esta actualización documental.
