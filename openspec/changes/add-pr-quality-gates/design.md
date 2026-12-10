# Diseño

## Contexto

El workflow `Release Images` se dispara con `release.created`; ejecuta pytest, la suite frontend y luego compila y publica la imagen frontend. No valida Pull Requests. `Bump argocd-apps images` responde al resultado de ese release y opera sobre otro repositorio, por lo que queda fuera de este cambio.

Las versiones de runtime ya usadas son Python 3.12 y Node 22. El repositorio documenta OpenSpec CLI 2.3.0. Las dependencias actuales incluyen pytest y Vitest, pero no `pytest-cov` ni un proveedor `@vitest/coverage-*`; no hay un mecanismo de cobertura configurado que el nuevo workflow pueda activar sin añadir herramientas.

## Objetivos y exclusiones

**Objetivos:**

- Ejecutar validaciones en cada PR cuyo destino sea `main`, también para PRs de forks, con resultados separados por control.
- Reutilizar las suites completas para que se ejecuten los tests existentes de autenticación y autorización.
- Validar estructura OpenSpec con la versión CLI documentada para el repositorio.
- Mantener los workflows de release y la configuración de ramas intactos.

**Fuera de alcance:**

- Cambios a lógica de negocio o nuevos tests funcionales.
- Configurar protección de `main`, revisores requeridos o checks obligatorios para merge.
- Añadir herramientas de cobertura o establecer umbrales sin un baseline.
- Modificar workflows que publican imágenes o actualizan `argocd-apps`.

## Decisiones

### Añadir un workflow independiente para PR

Crear `.github/workflows/pr-quality-gates.yml` con disparador `pull_request` limitado a la rama destino `main`. Usar el evento `pull_request`, no `pull_request_target`, y sin filtro por rutas, de modo que cada actualización de cualquier PR a `main` ejecute los controles sin exponer secretos a código del PR.

Se elige un workflow separado porque el workflow de release solo corre después de crear un release y la restricción exige conservarlo sin cambios.

### Ejecutar cuatro jobs independientes

Los jobs se ejecutarán en paralelo en `ubuntu-latest`; cada resultado quedará identificado en el PR.

| Job | Preparación y comando |
|---|---|
| `backend-tests` | Python 3.12; instalar `pip install -e "backend[dev]"`; ejecutar `pytest backend/tests`. Incluye los tests existentes de autenticación y autorización que forman parte de esa suite. |
| `frontend-tests` | Node 22; ejecutar `npm --prefix frontend ci` y `npm --prefix frontend run test -- --configuration=ci`. La suite completa incluye los tests frontend existentes de auth y guards. |
| `frontend-build` | Node 22; ejecutar `npm --prefix frontend ci` y `npm --prefix frontend run build`. |
| `openspec-strict` | Node 22.20 o posterior; instalar OpenSpec CLI 2.3.0 y ejecutar `openspec validate --all --strict`. La instalación npm de OpenSpec requiere Node 22.20 o posterior según la [documentación oficial](https://openspec.dev/docs/installation). |

Los jobs de tests y build frontend instalarán dependencias por separado para mantener resultados y fallos independientes. No se añade un job de seguridad separado: la suite backend y frontend completas ejecutan los tests existentes solicitados.

### Mantener mínimos permisos y no declarar secretos

El workflow declarará `permissions: contents: read`, no usará referencias a `${{ secrets.* }}` ni pedirá permisos de escritura. La instalación de dependencias y del CLI usa los paquetes públicos y el código del repositorio.

### Cobertura únicamente si ya está disponible

Los jobs conservarán o subirán el informe solo si las herramientas ya configuradas lo producen. La inspección actual no encontró proveedores de cobertura; por tanto, la primera implementación podrá no generar informes. No instalar nuevos proveedores ni aplicar porcentajes mínimos dentro de este cambio.

Los checks se publicarán como resultados del workflow, pero no serán obligatorios para merge mientras la protección de `main` permanezca sin cambios.

## Riesgos y compensaciones

- [Los checks fallidos no bloquean por sí solos un merge] → La protección de `main` está expresamente fuera de alcance; los estados serán visibles para quienes revisan el PR.
- [La suite incluye casos de autorización sin cobertura específica] → El workflow ejecuta lo existente, pero no declara completa la cobertura funcional. La matriz OpenSpec ya identifica casos residuales; resolverlos requiere otro alcance.
- [Cuatro jobs repiten la instalación de dependencias frontend] → Se mantiene la independencia de los estados; el caching puede añadirse en la implementación sin cambiar los comandos ni el contrato.
- [No hay cobertura configurada] → La ejecución no falla por ausencia del informe y no inventa un baseline.

## Plan de migración

1. Añadir el nuevo workflow sin modificar los dos workflows existentes.
2. Revisar una ejecución de PR para confirmar disparador, comandos, estados por job, permisos y ausencia de referencias a secretos.
3. Confirmar que la ausencia de cobertura configurada no hace fallar ningún job.

Para revertir el cambio basta retirar `.github/workflows/pr-quality-gates.yml`; no requiere migraciones ni afecta a releases existentes.
