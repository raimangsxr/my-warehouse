# Spec Delta

## ADDED Requirements

### Requirement: Eliminación permanente de artículos en papelera
El sistema SHALL permitir únicamente a los Administradores eliminar definitivamente uno o varios artículos de la papelera de su warehouse, con confirmación previa y sin opción de deshacer.

#### Scenario: Administrador elimina un artículo
- **GIVEN** un artículo pertenece al warehouse del Administrador y ya está en la papelera
- **WHEN** el Administrador confirma «Eliminar permanentemente» para ese artículo
- **THEN** el artículo desaparece de la papelera y ya no puede restaurarse, y el sistema mantiene la integridad de sus datos relacionados y de la sincronización.

#### Scenario: Administrador elimina varios artículos
- **GIVEN** varios artículos de la papelera están seleccionados
- **WHEN** el Administrador confirma la eliminación permanente de la selección
- **THEN** el sistema informa del resultado de cada operación y conserva seleccionados los artículos cuya eliminación haya fallado.

#### Scenario: Contribuidor consulta la papelera
- **WHEN** un Contribuidor abre la papelera
- **THEN** puede consultar y restaurar artículos conforme a los permisos existentes, pero no ve la acción de eliminación permanente.

#### Scenario: Contribuidor intenta eliminar mediante la API
- **WHEN** un Contribuidor solicita eliminar permanentemente un artículo mediante la API
- **THEN** el backend deniega la operación y el artículo permanece intacto.

#### Scenario: Artículo activo o de otro almacén
- **WHEN** un Administrador solicita eliminar permanentemente un artículo activo o ajeno a su warehouse
- **THEN** el backend rechaza la operación sin alterar ese artículo ni sus datos relacionados.

#### Scenario: Reenvío offline después de una purga
- **GIVEN** un cliente conserva comandos offline para un artículo que ya fue eliminado definitivamente
- **WHEN** sincroniza esos comandos o recibe el cambio de purga
- **THEN** el servidor no recrea ni modifica el artículo, confirma como rechazados los comandos atrasados, publica la purga con el cursor normal y el cliente elimina sus comandos y conflictos pendientes para ese artículo.

#### Scenario: Limpiar una foto privada local
- **GIVEN** un artículo en papelera tiene una foto local sin referencias compartidas
- **WHEN** un Administrador lo elimina definitivamente
- **THEN** la foto se retira del almacenamiento y su URL privada devuelve 404, mientras las fotos externas o referenciadas por otro artículo o borrador se conservan.

#### Scenario: Recuperar una limpieza de foto interrumpida
- **GIVEN** una foto se movió a cuarentena durante una purga que todavía no confirmó la transacción
- **WHEN** el backend recupera una limpieza interrumpida
- **THEN** restaura la foto si no existe lápida y la elimina de cuarentena si la lápida confirma la purga.

#### Scenario: Cancelar confirmación
- **WHEN** el Administrador cancela la confirmación de eliminación permanente
- **THEN** no se envía la solicitud de borrado y los artículos permanecen en la papelera.

#### Scenario: Cajas fuera del borrado permanente
- **WHEN** una persona consulta la pestaña de cajas de la papelera
- **THEN** no dispone de una acción de eliminación permanente de cajas.
