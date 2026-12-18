# Tasks

## 1. Configuración y contratos

- [x] 1.1 Añadir migración y modelo para `max_attempts` con valor 3 y rango 1–10; verificar upgrade sobre configuraciones existentes y validación de base de datos.
- [x] 1.2 Ampliar API de settings con lectura y escritura administrativa del límite por almacén; verificar valor inicial, límites inválidos, autorización y aislamiento en pruebas API.

## 2. Entrega y reintentos

- [x] 2.1 Aplicar el límite por destinatario y periodo a todos los fallos, incluidos timeout, desconexión y configuración; registrar categoría segura y verificar en pruebas el tercer intento, el agotamiento y la ausencia de reenvío tras éxito.
- [x] 2.2 Verificar en PostgreSQL ejecuciones concurrentes, reintentos y cambio del límite durante el periodo; comprobar que no se omiten las pruebas críticas por falta de `TEST_POSTGRES_URL`.

## 3. Visibilidad para administradores

- [x] 3.1 Exponer el estado agregado de entregas agotadas del periodo actual solo a Administradores del almacén; verificar aislamiento, ausencia de secretos y restablecimiento al cambiar de periodo.
- [x] 3.2 Añadir control de límite y aviso de agotamiento en Configuración; verificar componente, errores de guardado y actualización de valores desde el servidor.

## 4. Integración y cierre

- [x] 4.1 Ejecutar los escenarios de la delta spec y los gates locales aplicables de `.github/workflows/pr-quality-gates.yml`; revisar el diff y registrar resultados reales y limitaciones.

## Workflow follow-up

- Sincronizar la delta spec y archivar el change después de cumplir los criterios de cierre del proyecto.
