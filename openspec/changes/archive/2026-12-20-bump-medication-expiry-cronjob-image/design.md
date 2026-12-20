# Design

## Context

Ver `proposal.md` para la motivación. `bump-app.yml` calcula una referencia backend y otra frontend para el tag de release, y su bloque Python aplica esas referencias a tres destinos explícitos. El manifiesto remoto `manifests/my-warehouse/medication-expiry-cronjob.yaml` consume la misma imagen backend. La prueba existente de propagación de tags está en `frontend/scripts/release-image-tags.test.mjs`.

## Goals / Non-Goals

**Goals:** Añadir el manifiesto remoto del CronJob al bump de backend y proteger esa relación con una regresión.

**Non-Goals:** Cambiar el disparador del workflow, la clasificación de auto-merge, el horario de avisos o los manifiestos locales de `deploy/k8s`.

## Decisions

- Añadir `medication-expiry-cronjob.yaml` al mapa `targets` usando `BACKEND_IMAGE` como patrón y la referencia `BACKEND` como reemplazo. El CronJob ejecuta código de la imagen backend, así que debe compartir la misma referencia publicada.
- Ampliar `release-image-tags.test.mjs` para comprobar que el destino del CronJob aparece asociado al bump de backend. La regresión debe verificar el destino remoto del workflow; no debe añadir el manifiesto local del CronJob a la comprobación de tags de `deploy/k8s`, que cubre otro conjunto de manifiestos.
- Mantener el mecanismo existente de `changed.txt`, commit y PR. Al cambiar el archivo, el control de diff y el staging del directorio de manifiestos lo incluirán automáticamente.

## Risks / Trade-offs

- Si se renombra o elimina el manifiesto remoto, la lectura del destino fallará y la ejecución del bump terminará con error. El archivo existe actualmente en `main` y la regresión protegerá su ruta dentro del workflow.

## Migration Plan

No requiere migración de datos. Tras integrar el cambio, la siguiente release que produzca una diferencia de tag generará una PR que incluya el CronJob; ArgoCD aplicará el nuevo manifiesto cuando esa PR se integre según el flujo existente. Para revertirlo, se elimina el destino del mapa del workflow.
