# Propuesta

## Motivo

Los workflows actuales de my-warehouse validan y construyen las imágenes al crear un release, no en cada Pull Request hacia `main`. Ejecutar esos controles antes de integrar los cambios permite detectar fallos de backend, frontend y especificaciones con feedback asociado al PR.

## Cambios

- Añadir un workflow de GitHub Actions disparado por `pull_request` con destino a `main`, separado de los workflows de release existentes.
- Ejecutar `pytest backend/tests`, `npm --prefix frontend run test -- --configuration=ci`, `npm --prefix frontend run build` y `openspec validate --all --strict`.
- Incluir las pruebas existentes de autenticación, seguridad y autorización mediante las suites backend y frontend completas; no cambiar lógica de negocio.
- Registrar cobertura solo si las herramientas ya disponibles pueden producirla. No establecer umbral ni exigir un número concreto de pruebas.
- Mantener sin cambios la protección de `main`; los resultados del workflow serán visibles en el PR, pero este cambio no configura reglas que bloqueen el merge.
- Usar permisos mínimos y no añadir secretos a los workflows.

## Capacidades

### Capacidades nuevas

- `pr-quality-gates`: validaciones automáticas que se ejecutan en los Pull Requests dirigidos a `main`.

### Capacidades modificadas

Ninguna.

## Impacto

- Se añadirá un workflow en `.github/workflows/`.
- El workflow usará los comandos, versiones de runtime y dependencias ya presentes en la configuración del backend y frontend, e instalará la versión de OpenSpec CLI fijada para el repositorio.
- No se modificarán workflows de release, código de producto, lógica de negocio, dependencias de cobertura ni configuración de protección de ramas.
