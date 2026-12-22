# app-navigation Specification

## Purpose

Define la estructura de navegación de la aplicación autenticada en escritorio y móvil: secciones, visibilidad por rol, contexto del almacén activo, búsqueda global y estado de sincronización.

## Requirements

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

### Requirement: Navegacion inferior en movil
La aplicación SHALL presentar en móvil una barra inferior con Inicio, Cajas, Escanear (acción central destacada), Lotes y Más, donde Más agrupa Historial, Administración según rol y Cuenta, y el cambio de almacén.

#### Scenario: Abrir Mas
- **WHEN** una persona pulsa Más en móvil
- **THEN** ve el almacén activo con su rol y acceso para cambiarlo, Actividad y Papelera, las entradas de Administración si es Administrador, Perfil y Cerrar sesión.

#### Scenario: Escanear desde la barra inferior
- **WHEN** una persona pulsa Escanear en la barra inferior
- **THEN** se abre la pantalla de escaneo de QR.

### Requirement: Contexto de almacen y rol coherente
La aplicación SHALL mostrar en todas las rutas autenticadas el nombre del almacén activo, nunca su identificador interno, y el rol real de la persona en él, conservando las entradas de navegación de ese rol.

#### Scenario: Administrador abre Perfil
- **GIVEN** un Administrador con un almacén activo
- **WHEN** abre `/app/profile` o `/app/warehouses`
- **THEN** la navegación muestra el nombre del almacén y «Administrador», y sigue ofreciendo las entradas de Administración.

#### Scenario: Sin almacen activo
- **GIVEN** una sesión sin almacén activo
- **WHEN** se muestra la navegación
- **THEN** solo ofrece elegir o crear almacén, Perfil y Cerrar sesión, sin mostrar identificadores.

### Requirement: Cambio rapido de almacen
La aplicación SHALL permitir cambiar el almacén activo desde la navegación, en escritorio y en móvil, mostrando el rol de cada almacén.

#### Scenario: Cambiar de almacen
- **GIVEN** una persona miembro de dos almacenes
- **WHEN** elige el otro almacén desde el selector de la navegación
- **THEN** la aplicación pasa a ese almacén, actualiza el rol mostrado y vuelve a Inicio.

### Requirement: Busqueda global accesible
La aplicación SHALL ofrecer en escritorio un campo de búsqueda global en la barra superior, enfocable con ⌘K o Ctrl+K, que lleva a los resultados del inventario.

#### Scenario: Atajo de teclado
- **WHEN** una persona pulsa ⌘K o Ctrl+K en una pantalla autenticada
- **THEN** el foco pasa al campo de búsqueda global.

#### Scenario: Buscar desde otra pantalla
- **GIVEN** una persona en la pantalla de Actividad
- **WHEN** escribe un término en la búsqueda global y lo confirma
- **THEN** llega a Inicio con ese término aplicado como búsqueda.

### Requirement: Indicador de sincronizacion siempre visible
La aplicación SHALL mostrar en la barra superior el estado de sincronización (al día, cambios pendientes, sin conexión) y permitir sincronizar desde él.

#### Scenario: Cambios pendientes
- **GIVEN** comandos en la cola offline
- **WHEN** se muestra la barra superior
- **THEN** el indicador muestra el número de cambios pendientes y al pulsarlo ofrece sincronizar ahora.

#### Scenario: Sin conexion
- **WHEN** el navegador pierde la conexión
- **THEN** el indicador cambia a «Sin conexión» sin bloquear la navegación.

### Requirement: Marca del shell alineada con el icono PWA
El shell autenticado SHALL mostrar la misma identidad visual regular que identifica la PWA en todos sus layouts.

#### Scenario: Shell de escritorio o tablet
- **GIVEN** una persona autenticada usa la aplicación en escritorio o tablet
- **WHEN** se muestra el shell autenticado
- **THEN** la marca del shell usa la imagen regular de la PWA y conserva el nombre de la aplicación.

#### Scenario: Shell en teléfono
- **GIVEN** una persona autenticada usa la aplicación en un teléfono, en el navegador o instalada como PWA
- **WHEN** se muestra el shell autenticado
- **THEN** la misma imagen regular de la PWA es visible en el shell sin ocultar el selector del almacén ni el indicador de sincronización.
