# Spec Delta

## ADDED Requirements

### Requirement: Resultado de escaneo con acciones directas
La pantalla de escaneo SHALL mostrar la caja identificada con su ruta y número de artículos, y ofrecer abrirla o crear un lote en ella.

#### Scenario: Codigo leido
- **WHEN** la cámara o la entrada manual identifican una caja accesible
- **THEN** la pantalla muestra «Caja encontrada» con su nombre, ruta y número de artículos, y las acciones «Abrir caja» y «Nuevo lote aquí».

#### Scenario: Caja de otro almacen
- **GIVEN** la caja escaneada pertenece a otro almacén del que la persona es miembro
- **WHEN** se identifica la caja
- **THEN** la aplicación cambia a ese almacén, lo indica y muestra la caja encontrada.

#### Scenario: Codigo no encontrado
- **WHEN** el código introducido no corresponde a ninguna caja accesible
- **THEN** la pantalla muestra un error comprensible sin abandonar la pantalla de escaneo.

### Requirement: Cajas escaneadas recientemente
La pantalla de escaneo SHALL listar las últimas cajas identificadas en el dispositivo para el almacén activo, guardadas solo localmente.

#### Scenario: Volver a una caja reciente
- **WHEN** una persona abre Escanear tras haber identificado cajas antes
- **THEN** ve hasta cinco cajas recientes con su código y cuándo se escanearon, y puede abrir cualquiera de ellas.

#### Scenario: Cerrar sesion
- **WHEN** la persona cierra sesión
- **THEN** la lista de cajas recientes del dispositivo se borra.
