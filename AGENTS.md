# AGENTS.md — my-warehouse

## Proyecto y método

Aplicación de inventario con FastAPI, PostgreSQL, Angular, PWA, Docker Compose, GitHub Actions y Kubernetes. Inspecciona el código y la configuración relevantes antes de asumir detalles.

OpenSpec 2.3 es el único método SDD. `openspec/config.yaml` debe conservar `schema: spec-driven`; `openspec/specs/` contiene requisitos vigentes y `openspec/changes/` los changes activos y archivados. Usa las skills instaladas en `.agents/skills/openspec-*/`; no reintroduzcas Spec Kit, Orca ni otros ciclos de especificación.

## Planificación y aprobación

Explora cuando los requisitos o la causa sean inciertos y propón un change para cambios funcionales no triviales. La aprobación funcional del propietario es necesaria antes de implementar una propuesta. Un hallazgo de auditoría o un change propuesto no autoriza su implementación. No edites specs canónicas fuera del ciclo OpenSpec. El mantenimiento documental que no cambia el comportamiento puede hacerse directamente.

## Implementación de un change aprobado

Cuando se solicite implementar un change ya aprobado, completa el ciclo de forma autónoma y sin pedir permisos intermedios:

1. Revisa `git status`, actualiza la referencia de `main` y prepara una rama adecuada desde ella si aún no existe. Preserva todos los cambios locales; no sobrescribas, descartes ni mezcles trabajo ajeno.
2. Aplica el change con las skills OpenSpec, siguiendo propuesta, diseño, delta specs y tareas aprobadas. Completa las tareas y verifica los escenarios de aceptación.
3. Ejecuta pruebas específicas durante el desarrollo, corrige fallos y revisa el diff completo. Examina autorización, aislamiento, concurrencia, integridad, migraciones y compatibilidad cuando correspondan.
4. Continúa hasta cumplir los criterios de cierre. Si surge un conflicto material de diseño, actualiza el change antes de implementar otra solución; no amplíes el alcance en silencio.

## Definición de terminado

Una implementación está lista para PR cuando las tareas y escenarios OpenSpec están verificados, la revisión técnica no tiene bloqueantes, las pruebas relevantes y los gates locales aplicables pasan, y las pruebas críticas de integración se ejecutaron realmente sin skips silenciosos. Las delta specs deben estar sincronizadas, el change archivado y el diff aislado de cambios ajenos. No archives cambios incompletos.

Consulta `.github/workflows/pr-quality-gates.yml` para comandos y versiones. Ejecuta la validación final aplicable: backend, frontend, build, Ruff, `openspec validate --all --strict` y `git diff --check`. No repitas suites sin cambios relevantes. Registra resultados reales y las limitaciones de verificación.

## Entrega de una implementación aprobada

La solicitud de implementar un change aprobado autoriza, por defecto, staging selectivo, commit convencional, push de la rama, PR hacia `main`, seguimiento de los quality gates de GitHub y corrección de fallos propios del PR. Sigue hasta que el PR esté listo para revisión. No hagas merge automático, publiques releases ni despliegues. Respeta cualquier petición expresa de una fase limitada o prohibición de commit, push o archivo. No fuerces push ni reescribas historial.

## Bloqueantes y límites

Detente para obtener aprobación solo ante una nueva decisión funcional, un cambio incompatible de API o datos, riesgo de pérdida de información, modificaciones de infraestructura o producción, conflicto con trabajo local ajeno o un defecto importante que exija cambiar el alcance. No pidas permiso para tareas mecánicas, pruebas, revisiones o correcciones dentro del alcance aprobado. No accedas a datos de producción, credenciales ni secretos.

En código relevante, impón autorización y aislamiento de warehouse en backend; protege media y tokens; conserva transacciones, idempotencia y datos ajenos en operaciones de inventario; preserva cursores y cambios offline; distingue fallos de red de errores HTTP; alinea contratos FastAPI/TypeScript y evita caches privadas. Añade regresiones para cambios funcionales sin debilitar pruebas.

## Auditorías y comunicación

Los informes en `docs/audits/` son documentación histórica: consúltalos cuando el trabajo derive de un hallazgo, no en cada tarea. Comunica avances relevantes en español sin interrumpir el trabajo. Al terminar, informa del PR y sus checks, cambios realizados, pruebas ejecutadas, riesgos y decisiones pendientes. No afirmes que una validación pasó sin evidencia.
