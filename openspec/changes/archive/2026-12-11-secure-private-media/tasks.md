# Tasks

## 1. Entrega privada

- [x] 1.1 Sustituir `StaticFiles` por entrega de media con autenticación, membresía y path seguro; probar anónimo, otro warehouse, miembro vigente y retirado.
- [x] 1.2 Actualizar carga de fotos existentes y nuevas en listas, detalle e intake mediante solicitudes autenticadas; probar renderizado y revocación de URLs de objeto al cambiar de vista o warehouse.

## 2. PWA y subida

- [x] 2.1 Excluir `/media/**` de la cache PWA y purgar cache histórica de media; verificar en navegador con Service Worker que una retirada no muestra la imagen almacenada.
- [x] 2.2 Limitar lectura de subida individual a 10 MiB más un bloque y limpiar temporales al rechazar; probar tamaño exacto y exceso sin archivo residual.

## 3. Integración

- [x] 3.1 Ejecutar suites backend/frontend, build y `openspec validate --all --strict`; verificar URLs históricas en entorno local de prueba.
