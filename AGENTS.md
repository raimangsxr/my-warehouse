# AGENTS.md — my-warehouse

## Proyecto

Aplicación de gestión de almacenes e inventario: FastAPI/Python, PostgreSQL, Angular/TypeScript, PWA, Docker Compose, GitHub Actions y Kubernetes. Inspecciona primero el código y la configuración relevantes.

## Especificación y cambios

OpenSpec 2.3 es el único método SDD del repositorio. La configuración está en `openspec/config.yaml`; las especificaciones vigentes en `openspec/specs/`; los cambios activos y archivados en `openspec/changes/`. No reintroduzcas Spec Kit, Orca ni sistemas SDD paralelos.

Para cambios funcionales no triviales:
1. Explora si los requisitos o la causa no están claros.
2. Propón un change con sus artefactos requeridos.
3. Aplica solo si la implementación se solicitó o aprobó.
4. Verifica los escenarios de aceptación y las pruebas.
5. Sincroniza o archiva solo cuando corresponda y esté autorizado.

Usa los skills instalados en `.agents/skills/openspec-*/`. Una propuesta no modifica código; no cambies specs canónicas fuera del ciclo OpenSpec ni archives un change incompleto. Los hallazgos de auditoría son evidencia, no requisitos automáticos. La documentación y el mantenimiento explícitamente pedidos pueden hacerse directamente si no cambian el comportamiento observable.

## Seguridad e integridad

- Impón autorización en backend; valida membresía, rol y aislamiento de warehouse en cada operación protegida.
- Trata media privada, tokens y datos personales como sensibles; evita exponerlos en logs.
- Mantén en una transacción las mutaciones de inventario y sus registros de auditoría; considera concurrencia e idempotencia.
- En borrados, preserva warehouses y cuentas no afectadas; evita cascadas no previstas y revisa compatibilidad de migraciones.
- En sincronización offline conserva cursores, paginación y cambios; distingue fallos de conectividad de errores HTTP y aplica la misma autorización que en línea.
- Mantén alineados los contratos FastAPI/TypeScript; gestiona estados de carga, error y autenticación; no caches respuestas privadas.

## Implementación y validación

Sigue la arquitectura y convenciones existentes; limita el diff al alcance pedido. Añade o ajusta pruebas para el comportamiento cambiado, incluidos permisos y fallos relevantes. No elimines pruebas para hacer pasar una build.

Consulta `.github/workflows/pr-quality-gates.yml` para los gates y versiones de CI. Ejecuta las comprobaciones aplicables; para un cambio funcional, incluye backend, frontend, build, Ruff cuando aplique, `openspec validate --all --strict` y `git diff --check`. `openspec list` muestra los changes activos. Informa resultados reales y cualquier validación que no pudo ejecutarse.

## Auditorías

Informes actuales:
- `docs/audits/2026-12-11/AUDIT-REPORT.md`
- `docs/audits/2026-12-11/REMEDIATION-PLAN.md`

Para remediar un hallazgo, revisa su evidencia, el change OpenSpec correspondiente y sus criterios. Implementa solo el alcance aprobado, agrega regresiones y registra riesgos residuales sin ampliar el trabajo.

## Git y autonomía

Trabaja en la rama actual y revisa `git status` antes de cambios sustanciales. Conserva cambios existentes, archivos sin seguimiento y modificaciones de otras personas. Prepara un diff focalizado; no descartes trabajo ni hagas commits automáticamente.

Puedes leer, inspeccionar y ejecutar comprobaciones locales. No hagas push, merge, deploy, cambios de protección de ramas, operaciones destructivas de base de datos, acceso a producción/secretos, modificaciones de Kubernetes ni cambios incompatibles de API/datos sin autorización y plan aprobados. No fuerces push ni reescribas historial.

## Comunicación

Comunica en español, de forma concisa. Al terminar, indica los cambios, requisitos o changes OpenSpec relacionados, validaciones y resultados, riesgos pendientes y decisiones que requieran intervención humana.
