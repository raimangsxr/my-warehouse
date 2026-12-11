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

Las siete capacidades sin spec canónica se crearán al sincronizar. `ai-and-intake`, `offline-and-sync` y `runtime-and-release` ya tienen specs canónicas por changes archivados; sus deltas se fusionarán de forma aditiva, conservando los requisitos consolidados.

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
- Las integraciones OpenSpec 2.3 están verificadas estáticamente en disco; Codex se probó en esta migración. La prueba runtime de Claude Code, Cursor y OpenCode queda aplazada y no bloquea el cierre metodológico.
- Los nombres de rutas `specs/...` usados en el diseño son referencias históricas del backup; no describen archivos activos del checkout.
- Los cuatro quality gates del PR #11 están en verde. La revisión del propietario y la aceptación explícita de los riesgos documentados siguen pendientes antes de sincronizar y archivar. No se exigen nuevas pruebas funcionales para cerrar la migración.

## Non-Goals

- No usar Orca, Spec Kit ni gobernanza personalizada como parte del flujo vigente.
- No convertir los once expedientes históricos en once changes OpenSpec activos.
- No implementar funcionalidades de producto ni modificar las especificaciones durante esta actualización documental.
