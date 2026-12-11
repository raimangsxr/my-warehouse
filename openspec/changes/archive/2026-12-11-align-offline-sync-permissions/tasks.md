# Tasks

## 1. Autorización de push

- [x] 1.1 Validar membresía y todos los tipos de comando antes de aplicar el lote; probar Contribuidor con stock/favoritos, tipo privilegiado y lote mixto sin efectos parciales.
- [x] 1.2 Probar aislamiento entre warehouses, retirada de miembro y deduplicación del mismo `command_id` tras respuesta perdida.

## 2. Cliente offline

- [x] 2.1 Compartir una clasificación de fallos HTTP entre Home y detalle, encolando solo por conectividad; probar status 0 y respuestas 400/403/409/500 en ambas vistas.
- [x] 2.2 Ofrecer acción de envío manual de cola a Contribuidores sin invocar pull ni conflictos administrativos; probar acceso por rol, éxito, rechazo y cola restante.

## 3. Integración

- [x] 3.1 Ejecutar suites backend/frontend, build y `openspec validate --all --strict`; verificar el flujo de Contribuidor offline con dos comandos en entorno local de prueba.
