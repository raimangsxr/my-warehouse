# medication-expiry-notifications Specification

## Purpose

Define los avisos mensuales de caducidad de cajas físicas de medicamentos, su programación por almacén y la entrega a sus miembros vigentes.

## Requirements

### Requirement: Clasificación mensual de caducidad
El sistema SHALL interpretar `MM/AAAA` como válido hasta el último día de ese mes y SHALL clasificar cada caja física disponible según su mes de caducidad.

#### Scenario: Mes próximo y mes actual
- **GIVEN** la comprobación se realiza el día 1 de enero
- **WHEN** hay cajas disponibles con caducidad enero y febrero del mismo año
- **THEN** la primera se clasifica como «caduca este mes» y la segunda como «caduca el mes que viene».

#### Scenario: Caja caducada
- **GIVEN** la comprobación se realiza el día 1 de marzo
- **WHEN** hay una caja disponible con caducidad enero del mismo año
- **THEN** se clasifica como «caducó hace 2 meses».

### Requirement: Recordatorios mensuales hasta la retirada
El sistema SHALL incluir cada mes las cajas físicas disponibles próximas a caducar o ya caducadas y SHALL dejar de incluirlas tras su retirada o cuando el artículo deje de estar activo.

#### Scenario: Caducidad persistente
- **GIVEN** una caja disponible caducó en enero
- **WHEN** se ejecutan las comprobaciones de febrero y marzo
- **THEN** aparece en ambos meses, con el número de meses transcurridos actualizado.

#### Scenario: Caja retirada
- **GIVEN** una caja física generó un aviso el mes anterior
- **WHEN** se retira antes de la siguiente comprobación
- **THEN** no vuelve a aparecer en los avisos.

### Requirement: Programación por almacén
Cada almacén SHALL tener un horario mensual de avisos configurable por sus Administradores, con valor inicial día 1 a las 02:00 en la zona horaria configurada para la aplicación.

#### Scenario: Horario inicial
- **WHEN** se crea un almacén sin configuración de avisos
- **THEN** su próxima comprobación corresponde al día 1 del mes a las 02:00.

#### Scenario: Horario cambiado
- **WHEN** un Administrador guarda otro día y hora para su almacén
- **THEN** las siguientes comprobaciones de ese almacén respetan el horario guardado sin alterar otros almacenes.

### Requirement: Entrega mensual a miembros vigentes
El sistema SHALL enviar un resumen de caducidades del almacén a cada usuario con membresía vigente, usando el correo configurado para ese almacén, sin incluir datos de otros almacenes ni enviar mensajes vacíos.

#### Scenario: Miembros y ubicaciones
- **GIVEN** dos miembros vigentes y dos artículos llamados igual en estantes distintos
- **WHEN** corresponde enviar avisos
- **THEN** ambos miembros reciben un resumen que distingue cada medicamento por su ruta de caja y ninguno recibe datos de un almacén ajeno.

#### Scenario: Membresía retirada
- **WHEN** se retira a un miembro antes del envío
- **THEN** no se le envía el aviso de ese almacén.

#### Scenario: Sin cajas relevantes
- **WHEN** ningún medicamento del almacén caduca el mes próximo, este mes o lleva caducado
- **THEN** no se envía un correo de caducidad vacío.

### Requirement: Ejecución repetible de avisos
El sistema SHALL evitar duplicar envíos ya registrados como entregados para un mismo almacén, destinatario y mes de comprobación cuando la ejecución se repite, y SHALL conservar la posibilidad de reintentar destinatarios cuyo envío falló de forma confirmada.

#### Scenario: Disparador repetido
- **GIVEN** el envío del resumen mensual a un destinatario está registrado como entregado
- **WHEN** el trabajo se ejecuta de nuevo para el mismo mes
- **THEN** no recibe una segunda copia.

#### Scenario: Fallo de SMTP
- **GIVEN** falla la entrega a un destinatario y otros reciben su resumen
- **WHEN** se reintenta el trabajo
- **THEN** se vuelve a intentar solo el envío pendiente y no se duplican los ya entregados.
