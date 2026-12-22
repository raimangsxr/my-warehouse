# Spec Delta

## MODIFIED Requirements

### Requirement: Navegacion agrupada en escritorio
La aplicación SHALL presentar en escritorio una barra lateral persistente con las secciones Inventario (Inicio, Cajas, Lotes, Escanear), Historial (Actividad, Papelera) y Administración (Miembros, Conflictos, Informes, Configuración), marcando la sección activa.

#### Scenario: Administrador en escritorio
- **GIVEN** un Administrador con un almacén activo en un viewport de escritorio
- **WHEN** abre cualquier pantalla autenticada
- **THEN** ve las tres secciones con sus entradas, incluida Informes en Administración, y la entrada de la pantalla actual aparece marcada como activa.

#### Scenario: Contribuidor en escritorio
- **GIVEN** un Contribuidor con un almacén activo
- **WHEN** abre la aplicación
- **THEN** ve Inventario e Historial y no ve la sección Administración.

#### Scenario: Contadores en la navegacion
- **GIVEN** lotes pendientes de revisar o elementos en la papelera
- **WHEN** se muestra la barra lateral
- **THEN** Lotes y Papelera muestran su número de elementos.
