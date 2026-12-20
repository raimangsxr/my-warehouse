# Tasks

## 1. Actualizar el bump de imágenes

- [x] 1.1 Añadir `medication-expiry-cronjob.yaml` al mapa de destinos del workflow con el patrón y reemplazo de imagen backend; ampliar `release-image-tags.test.mjs` para cubrir ese destino y verificar con `npm --prefix frontend run test:release-version`.

## 2. Validación del change

- [x] 2.1 Verificar los escenarios de release correcto, evento `pull_request` y release fallida con `openspec validate --all --strict`; ejecutar `git diff --check` y confirmar que no se requiere una regresión E2E de UI porque el cambio no añade recorrido ni estado visible.
