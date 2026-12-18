# Spec Delta

## MODIFIED Requirements

### Requirement: Ejecución repetible de avisos
El sistema SHALL evitar duplicar envíos ya registrados como entregados para un mismo almacén, destinatario y mes de comprobación. Tras cualquier excepción del envío SHALL registrar el fallo y reintentar automáticamente en ejecuciones posteriores mientras el número de intentos sea menor que el límite configurado. SHALL dejar de reintentar al alcanzarlo, incluso si el resultado SMTP fue incierto.

#### Scenario: Disparador repetido
- **GIVEN** el envío del resumen mensual a un destinatario está registrado como entregado
- **WHEN** el trabajo se ejecuta de nuevo para el mismo mes
- **THEN** no recibe una segunda copia.

#### Scenario: Fallo de SMTP
- **GIVEN** falla la entrega a un destinatario y otros reciben su resumen
- **WHEN** se reintenta el trabajo y quedan intentos disponibles
- **THEN** se vuelve a intentar solo el envío pendiente y no se duplican los ya registrados como entregados.

#### Scenario: Resultado SMTP incierto
- **GIVEN** un timeout o desconexión causa una excepción de envío
- **WHEN** se ejecuta de nuevo el trabajo y quedan intentos disponibles
- **THEN** el envío se reintenta y el fallo anterior queda registrado sin secretos ni contenido del mensaje.

#### Scenario: Intentos agotados
- **GIVEN** un destinatario alcanza el límite configurado de intentos para el mes
- **WHEN** el trabajo se ejecuta otra vez en ese mes
- **THEN** no vuelve a enviarse el resumen a ese destinatario y el agotamiento queda visible para un Administrador del almacén.

## ADDED Requirements

### Requirement: Límite configurable de reintentos de avisos
Cada almacén SHALL iniciar con un límite de 3 intentos por destinatario y periodo mensual. Sus Administradores SHALL poder configurar un límite de 1 a 10 intentos para su almacén sin alterar otros almacenes. El límite actualizado SHALL aplicarse a las siguientes ejecuciones, incluidos los envíos pendientes del periodo actual.

#### Scenario: Valor inicial
- **WHEN** se consulta la configuración de un almacén sin ajuste previo
- **THEN** el límite de intentos mostrado y aplicado es 3.

#### Scenario: Cambio del límite
- **WHEN** un Administrador guarda un límite válido para su almacén
- **THEN** las siguientes ejecuciones respetan ese límite para sus destinatarios y no cambian el de otros almacenes.

#### Scenario: Límite inválido o usuario sin permisos
- **WHEN** se intenta guardar un límite fuera de 1 a 10 o un miembro sin permisos administrativos intenta cambiarlo
- **THEN** el servidor rechaza la petición y conserva la configuración anterior.
