# Tasks

## 1. Carga de fotos en el cliente

- [x] 1.1 Rastrear las vistas de tarjeta, lista y detalle que muestran `photo_url`; asegurar que usan el cargador privado compartido y añadir regresiones que comprueben una solicitud autenticada a `/api/private-media/...`, la imagen visible y ninguna solicitud de binario a `/media/...`.
- [x] 1.2 Cubrir URLs absolutas históricas del mismo origen y fotos de catálogos externos; verificar que las primeras usan la API privada y las externas conservan su host.

## 2. Bundle de producción y versión PWA

- [x] 2.1 Inyectar el tag de release tanto en la versión del bundle como en `ngsw.json` `appData.version`; verificar que ambos valores coinciden en una build de producción.
- [x] 2.2 Añadir una comprobación del artefacto frontend de producción con una foto histórica; verificar que la vista pide `/api/private-media/...`, recibe la imagen y no emite `GET /media/...`.

## 3. Despliegue compatible

- [x] 3.1 Alinear las referencias de frontend, backend y job de migración en los manifiestos Kubernetes al mismo tag de release compatible; verificar que los tags y la versión PWA coinciden.
- [x] 3.2 Revisar el flujo de release y bump de manifiestos; añadir una regresión que confirme que la release conserva el mismo tag para frontend, backend y migración.
- [x] 3.3 Ejecutar una verificación integrada en un entorno local de release; comprobar visualmente una foto de artículo y confirmar en la red del navegador que `/api/private-media/...` responde correctamente.
