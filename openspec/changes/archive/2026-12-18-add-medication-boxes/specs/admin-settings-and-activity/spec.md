# Spec Delta

## ADDED Requirements

### Requirement: Configuración de avisos reservada al Administrador
El sistema SHALL permitir solo a Administradores consultar y modificar el horario mensual de avisos de su almacén; los cambios SHALL afectar únicamente a ese almacén.

#### Scenario: Administrador modifica horario
- **WHEN** un Administrador guarda un día y hora válidos para su almacén
- **THEN** la configuración queda aplicada a sus próximos avisos y se registra quién la cambió.

#### Scenario: Contribuidor u otro almacén
- **WHEN** un Contribuidor o un usuario ajeno intenta consultar o cambiar esa configuración
- **THEN** el backend deniega el acceso sin revelar ni alterar el horario.

## MODIFIED Requirements

### Requirement: Configuracion por secciones con estado
La configuración del almacén SHALL organizarse en las secciones Correo, IA, Avisos de medicamentos, Sincronización y Copias, cada una con un indicador de si está configurada o requiere atención, sin mostrar de nuevo los secretos guardados.

#### Scenario: IA sin clave
- **GIVEN** un almacén sin clave de IA guardada
- **WHEN** un Administrador abre Configuración
- **THEN** la sección IA muestra el estado «Falta la clave» y las demás secciones su propio estado.

#### Scenario: Secreto guardado
- **WHEN** un Administrador vuelve a abrir una sección con contraseña SMTP o clave de IA guardadas
- **THEN** ve que existen, enmascaradas, y puede reemplazarlas sin poder leerlas.

#### Scenario: Avisos sin correo configurado
- **GIVEN** un almacén sin SMTP configurado
- **WHEN** un Administrador consulta Avisos de medicamentos
- **THEN** la sección indica que los correos requieren configurar SMTP y muestra el horario guardado o inicial.
