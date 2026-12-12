# Plan de remediación — 2026-12-11

## Estado de cierre — 2026-12-12

Los cinco changes del plan están archivados; sus PR se integraron en `main`. El estado por hallazgo y la evidencia de los gates están en [AUDIT-REPORT.md](./AUDIT-REPORT.md). Los riesgos no resueltos siguen pendientes en el registro de riesgos de ese informe.

| Change archivado | Hallazgos | PR | Estado |
| --- | --- | --- | --- |
| [secure-private-media](../../../openspec/changes/archive/2026-12-11-secure-private-media/proposal.md) | AUD-001, AUD-006 | [#12](https://github.com/raimangsxr/my-warehouse/pull/12) | Integrado y archivado; AUD-001 parcialmente resuelto por URLs externas, AUD-006 resuelto. |
| [align-offline-sync-permissions](../../../openspec/changes/archive/2026-12-11-align-offline-sync-permissions/proposal.md) | AUD-002, AUD-003 | [#13](https://github.com/raimangsxr/my-warehouse/pull/13) | Integrado y archivado; ambos hallazgos resueltos. |
| [preserve-sync-pagination](../../../openspec/changes/archive/2026-12-12-preserve-sync-pagination/proposal.md) | AUD-004 | [#14](https://github.com/raimangsxr/my-warehouse/pull/14) | Integrado y archivado; hallazgo resuelto, espera de writers pendiente de evaluación operativa. |
| [make-stock-adjustment-atomic](../../../openspec/changes/archive/2026-12-12-make-stock-adjustment-atomic/proposal.md) | AUD-005 | [#15](https://github.com/raimangsxr/my-warehouse/pull/15) | Integrado y archivado; hallazgo resuelto y gate PostgreSQL 16 confirmado en CI. |
| [validate-release-migrations](../../../openspec/changes/archive/2026-12-12-validate-release-migrations/proposal.md) | AUD-007 | [#17](https://github.com/raimangsxr/my-warehouse/pull/17) | Integrado y archivado; hallazgo resuelto, compatibilidad con datos legados pendiente de verificación. |

## Secuencia recomendada originalmente (ejecutada)

| Orden | Change | Hallazgos | Prioridad | Impacto | Esfuerzo | Dependencias |
| --- | --- | --- | --- | --- | --- | --- |
| 1 | [`secure-private-media`](../../../openspec/changes/archive/2026-12-11-secure-private-media/proposal.md) | AUD-001, AUD-006 | P1 | Privacidad de fotos y disponibilidad | L | Integrado en PR #12. |
| 2 | [`align-offline-sync-permissions`](../../../openspec/changes/archive/2026-12-11-align-offline-sync-permissions/proposal.md) | AUD-002, AUD-003 | P1 | Cola offline funcional y UI veraz | M | Integrado en PR #13. |
| 3 | [`preserve-sync-pagination`](../../../openspec/changes/archive/2026-12-12-preserve-sync-pagination/proposal.md) | AUD-004 | P1 | Continuidad del historial incremental | M | Integrado en PR #14. |
| 4 | [`make-stock-adjustment-atomic`](../../../openspec/changes/archive/2026-12-12-make-stock-adjustment-atomic/proposal.md) | AUD-005 | P2 | Integridad entre stock, actividad y sync | S | Integrado en PR #15. |
| 5 | [`validate-release-migrations`](../../../openspec/changes/archive/2026-12-12-validate-release-migrations/proposal.md) | AUD-007 | P2 | Bloqueo de releases con esquema roto | S | Integrado en PR #17. |

Las prioridades y dependencias reflejan el plan original. El orden de tabla es orientativo; los cinco PR constan integrados. Los riesgos residuales permanecen abiertos según el registro de [AUDIT-REPORT.md](./AUDIT-REPORT.md).

## Causas raíz y criterios de cierre

1. **Entrega de binarios fuera del modelo de autorización (AUD-001/006):** `/media` se sirve como estático sin membresía y la subida limita el tamaño después de leer. Cierre: petición anónima/ajena/retirada denegada; miembro vigente recibe foto histórica; PWA no conserva media privada; exceso de 10 MiB se rechaza sin consumo no acotado ni archivo residual.
2. **Contratos de cola offline desalineados (AUD-002/003):** el backend restringe push a Administrador y el cliente transforma rechazos HTTP en operaciones pendientes. Cierre: Contribuidor envía solo stock/favoritos propios, nunca comandos privilegiados; acción manual accesible; fallos 400/403/409/500 no encolan ni alteran la vista; fallo de conectividad sí encola.
3. **Cursor global con respuesta paginada (AUD-004):** el servidor devuelve máximo global después de limitar filas. Cierre: 501 y 1001 cambios recuperables sin huecos, incluso al fallar entre páginas.
4. **Doble commit de stock (AUD-005):** movimiento y auditoría se confirman por separado. Cierre: inyección de fallo deja cero efectos parciales; reintento de `command_id` no duplica stock.
5. **Gate de migraciones neutralizado (AUD-007):** `|| true` hace que el paso pase siempre. Cierre: migración rota bloquea antes del push; upgrade válido en PostgreSQL efímero permite continuar.

## Backlog justificado, sin change automático

| Elemento | Estado | Motivo y decisión pendiente |
| --- | --- | --- |
| URLs externas de fotografías | **Pendiente**; AUD-001 parcial | El origen externo controla autenticación, privacidad y revocación; no está cubierto por la entrega autorizada de media propia. |
| Pruebas offline en dispositivos reales | **Pendiente de verificación** | Las pruebas unitarias/integración no sustituyen la aceptación en dispositivos, navegador y Service Worker reales. |
| Espera de writers durante sync/pull | **Pendiente de evaluación operativa** | La barrera de lectura evita saltos, pero no se midieron esperas máximas bajo transacciones largas o carga representativa. |
| Compatibilidad de migraciones con datos legados | **Pendiente de verificación** | El gate prueba esquemas vacío y previo; no una base histórica representativa. |
| Access ordinario utilizable hasta 30 minutos tras cambio/reset de contraseña | **Pendiente de decisión de producto**, P2, confianza alta en mecanismo | La spec actual no exige revocación inmediata; refresh y access persistentes sí se revocan. Si se requiere corte inmediato tras compromiso, definir el contrato antes de abrir un change. |
| Tokens en localStorage | **Pendiente**, riesgo potencial P2 | Aumenta el impacto de un XSS, pero no se confirmó un XSS ni un incumplimiento de contrato. Evaluar junto a la política de sesión y CSP en una auditoría dinámica. |
| Búsqueda sin paginación en `list_items` | **Pendiente**, riesgo potencial P2 | `backend/app/api/v1/endpoints/items.py:237-288` carga y filtra en memoria; falta medición con volumen representativo para justificar un cambio de contrato. |
| Dependencias vulnerables | **No verificado; pendiente** | No se consultaron advisories ni se instalaron herramientas; no se atribuye vulnerabilidad a una versión sin evidencia fiable. |
| Estado remoto de branch protection y Kubernetes | **No verificado; pendiente** | No se accedió a configuración efectiva del clúster ni se comprobó protección remota de ramas. La inspección local no demuestra la configuración activa. |

## Decisiones de alcance de la propuesta inicial (histórico)

El alcance de media, permisos offline y secuencia quedó reflejado en los changes archivados y los PR #12, #13, #14, #15 y #17. La política de revocación inmediata de access ordinarios tras cambio/reset de contraseña sigue pendiente de decisión de producto. No se crea un change OpenSpec para ese riesgo sin un requisito aprobado.

La validación `openspec validate --all --strict` comprueba la estructura de las propuestas y specs, no su implementación funcional. Cada change requiere las pruebas específicas indicadas en su `tasks.md`, además de las suites existentes.
