# AGENTS.md — my-warehouse

## Proyecto y método

Aplicación de inventario con FastAPI, PostgreSQL, Angular, PWA, Docker Compose, GitHub Actions y Kubernetes. Inspecciona el código y la configuración relevantes antes de asumir detalles.

OpenSpec 2.3 es el único método SDD. `openspec/config.yaml` debe conservar `schema: spec-driven`; `openspec/specs/` contiene requisitos vigentes y `openspec/changes/` los changes activos y archivados. Usa las skills instaladas en `.agents/skills/openspec-*/`; no reintroduzcas Spec Kit, Orca ni otros ciclos de especificación.

## Planificación y aprobación

Explora cuando los requisitos o la causa sean inciertos y propón un change para cambios funcionales no triviales. La aprobación funcional del propietario es necesaria antes de implementar una propuesta. Un hallazgo de auditoría o un change propuesto no autoriza su implementación. No edites specs canónicas fuera del ciclo OpenSpec. El mantenimiento documental que no cambia el comportamiento puede hacerse directamente.

Para **cualquier** feature, fix u operación, determina desde el inicio cómo afecta a la interacción de los usuarios en escritorio y móvil, incluso si el cambio parece limitarse al backend, a datos o a infraestructura. En propuestas y planes con impacto visible, describe el recorrido de usuario, la ubicación de cada acción y estado, y los criterios de aceptación para ambos dispositivos. Si no hay impacto en la interfaz, deja constancia de la comprobación y su motivo. Nunca presupongas que una funcionalidad visible en escritorio también está disponible en móvil.

## Implementación de un change aprobado

Cuando se solicite implementar un change ya aprobado, completa el ciclo de forma autónoma y sin pedir permisos intermedios:

1. Revisa `git status`, actualiza la referencia de `main` y prepara una rama adecuada desde ella si aún no existe. Preserva todos los cambios locales; no sobrescribas, descartes ni mezcles trabajo ajeno.
2. Aplica el change con las skills OpenSpec, siguiendo propuesta, diseño, delta specs y tareas aprobadas. Completa las tareas y verifica los escenarios de aceptación.
3. Ejecuta pruebas específicas durante el desarrollo, corrige fallos y revisa el diff completo. Examina autorización, aislamiento, concurrencia, integridad, migraciones y compatibilidad cuando correspondan. Revisa también cada flujo afectado en escritorio y móvil: que las funciones sean visibles, descubribles y utilizables con ratón, teclado y tacto según el dispositivo; que navegación, formularios, diálogos, estados de carga, error y vacío, y contenido se adapten sin recortes, solapamientos ni desplazamiento horizontal involuntario.
4. Continúa hasta cumplir los criterios de cierre. Si surge un conflicto material de diseño, actualiza el change antes de implementar otra solución; no amplíes el alcance en silencio.

## Definición de terminado

Una implementación está lista para PR cuando las tareas y escenarios OpenSpec están verificados, la revisión técnica no tiene bloqueantes, las pruebas relevantes y los gates locales aplicables pasan, y las pruebas críticas de integración se ejecutaron realmente sin skips silenciosos. Las delta specs deben estar sincronizadas, el change archivado y el diff aislado de cambios ajenos. No archives cambios incompletos.

Todo cambio con impacto visible requiere una regresión que recorra la funcionalidad **en escritorio y móvil**, no solo una prueba de estilos o de presencia en el DOM. Usa los proyectos Playwright de `frontend/e2e/playwright.config.ts` (escritorio 1440×900, móvil 390×844 y móvil compacto 320×640) y amplía `frontend/e2e/journeys/` para cubrir el acceso a la función, su acción principal y el resultado observable en los tres tamaños. Comprueba los controles propios de cada diseño y que ninguno quede oculto o tapado; no excluyas un proyecto mediante `skip` sin un comportamiento alternativo explícito, probado y justificado en el change. Las pruebas existentes y el build por sí solos no demuestran que una función nueva esté disponible en móvil. Si un flujo requiere API real o comportamiento que la API simulada no representa, añade la verificación de integración o manual correspondiente y registra su resultado. Una función visible que falte o no pueda usarse en cualquiera de los dispositivos bloquea el cierre.

Consulta `.github/workflows/pr-quality-gates.yml` para comandos y versiones. Ejecuta la validación final aplicable: backend, frontend, build, Ruff, `openspec validate --all --strict` y `git diff --check`. No repitas suites sin cambios relevantes. Registra resultados reales y las limitaciones de verificación.

Si una prueba necesaria no puede ejecutarse porque el entorno local no arranca, falla una dependencia o falta una configuración (incluido `TEST_POSTGRES_URL` para las pruebas de integración PostgreSQL), intenta primero resolver el problema con medios locales seguros. Comprueba los skips: una suite que termina correctamente con pruebas críticas omitidas no satisface la definición de terminado. Si la solución requiere intervención del propietario, detén la validación y la entrega; informa qué prueba quedó bloqueada, el error o síntoma observado, la causa probable, una comprobación o paso concreto para solucionarlo y cómo verificar que el entorno ya funciona. No declares esas pruebas superadas ni archives el change o presentes el PR como listo. Tras la intervención del usuario, reanuda el trabajo desde la validación pendiente y continúa hasta los criterios de cierre, sin reiniciar las tareas ya completadas.

## Entrega de una implementación aprobada

La solicitud de implementar un change aprobado autoriza, por defecto, staging selectivo, commit convencional, push de la rama, PR hacia `main`, seguimiento de los quality gates de GitHub y corrección de fallos propios del PR. Sigue hasta que el PR esté listo para revisión. No hagas merge automático, publiques releases ni despliegues. Respeta cualquier petición expresa de una fase limitada o prohibición de commit, push o archivo. No fuerces push ni reescribas historial.

## Bloqueantes y límites

Detente para obtener aprobación solo ante una nueva decisión funcional, un cambio incompatible de API o datos, riesgo de pérdida de información, modificaciones de infraestructura o producción, conflicto con trabajo local ajeno o un defecto importante que exija cambiar el alcance. No pidas permiso para tareas mecánicas, pruebas, revisiones o correcciones dentro del alcance aprobado. No accedas a datos de producción, credenciales ni secretos.

En código relevante, impón autorización y aislamiento de warehouse en backend; protege media y tokens; conserva transacciones, idempotencia y datos ajenos en operaciones de inventario; preserva cursores y cambios offline; distingue fallos de red de errores HTTP; alinea contratos FastAPI/TypeScript y evita caches privadas. Añade regresiones para cambios funcionales sin debilitar pruebas.

## Auditorías y comunicación

Los informes en `docs/audits/` son documentación histórica: consúltalos cuando el trabajo derive de un hallazgo, no en cada tarea. Comunica avances relevantes en español sin interrumpir el trabajo. Al terminar, informa del PR y sus checks, cambios realizados, pruebas ejecutadas, cobertura de los recorridos de escritorio y móvil o la razón comprobada de que no aplican, riesgos y decisiones pendientes. No afirmes que una validación pasó sin evidencia.
