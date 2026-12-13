# Tasks

## 1. Identidad de versión del backend

- [x] 1.1 Añadir la configuración `APP_VERSION` con valor local por defecto `dev` y el endpoint público `GET /version`; verificar que responde con la versión configurada y que `GET /health` conserva su respuesta actual.
- [x] 1.2 Añadir pruebas backend para la versión inyectada y el fallback `dev`; verificar ejecutando la suite dirigida de configuración/API del backend.

## 2. Propagación y validación de la release

- [x] 2.1 Pasar el tag de GitHub al build del backend y a las etiquetas OCI de ambas imágenes, conservando los tags de imagen actuales; verificar con pruebas del workflow que frontend, backend, `latest` y `release-tag` parten del mismo valor.
- [x] 2.2 Añadir una fase previa a la publicación que construya las dos imágenes y compruebe el bundle, `ngsw.json`, `GET /version` y las etiquetas OCI; verificar los casos coincidente y discrepante y que una discrepancia impide publicar ambas imágenes.
- [x] 2.3 Actualizar las pruebas de release para validar artefactos generados con el tag y dejar de exigir que `package.json`, `package-lock.json`, `pyproject.toml` y manifiestos locales coincidan con el tag desplegado; verificar ejecutando `npm --prefix frontend run test:release-version`.

## 3. Verificación integrada

- [x] 3.1 Ejecutar las pruebas dirigidas de versión backend y frontend, comprobar el preflight de imágenes sin publicar, y verificar `openspec validate --all --strict` y `git diff --check`.
