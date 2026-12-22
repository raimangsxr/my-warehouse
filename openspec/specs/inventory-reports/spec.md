# inventory-reports Specification

## Purpose

Permite a los Administradores generar, revisar en pantalla e imprimir un informe formal del inventario de un almacén o de una caja, con la foto y los datos de cada artículo, en escritorio y en móvil.

## Requirements

### Requirement: Informe restringido a Administradores
El sistema SHALL permitir generar informes de inventario solo a Administradores del almacén. La API SHALL rechazar a quien no sea miembro del almacén o no tenga rol de Administrador, y la interfaz no SHALL ofrecer los accesos al informe a otros roles.

#### Scenario: Administrador genera un informe
- **GIVEN** un Administrador del almacén activo
- **WHEN** solicita el informe del almacén
- **THEN** recibe el informe completo de ese almacén.

#### Scenario: Contribuidor sin acceso
- **GIVEN** un Contribuidor del almacén
- **WHEN** solicita el informe por la API o abre `/app/reports` directamente
- **THEN** la API responde 403 y la aplicación no muestra el informe ni ofrece sus accesos en navegación ni en el detalle de caja.

#### Scenario: Persona ajena al almacén
- **GIVEN** una persona que no es miembro del almacén
- **WHEN** solicita su informe o el de una de sus cajas
- **THEN** la API lo rechaza sin revelar datos del almacén.

### Requirement: Alcance de almacén o de caja
El sistema SHALL generar el informe de un almacén completo o de una caja de ese almacén. El informe de una caja SHALL incluir por defecto todas sus subcajas, y SHALL poder limitarse a su contenido directo mediante el interruptor «Incluir subcajas». El informe no SHALL ofrecer otros filtros ni opciones de contenido.

#### Scenario: Informe del almacén
- **WHEN** un Administrador genera el informe del almacén
- **THEN** incluye todas las cajas que no están en la papelera, también la caja de entrada, con sus artículos.

#### Scenario: Informe de caja con subcajas
- **GIVEN** una caja con subcajas anidadas
- **WHEN** un Administrador genera su informe sin cambiar el interruptor
- **THEN** el informe incluye la caja y todo su subárbol.

#### Scenario: Solo contenido directo
- **WHEN** un Administrador desactiva «Incluir subcajas» en el informe de una caja
- **THEN** el informe se regenera con los artículos de esa caja únicamente y el resumen refleja ese alcance.

#### Scenario: Caja de otro almacén o en la papelera
- **WHEN** se solicita el informe de una caja que pertenece a otro almacén, no existe o está en la papelera
- **THEN** la API responde 404 y la aplicación indica que la caja no está disponible.

#### Scenario: Cambiar de alcance en la pantalla
- **GIVEN** un Administrador en la pantalla Informes
- **WHEN** elige «Una caja» y selecciona una caja
- **THEN** la vista previa pasa a mostrar el informe de esa caja.

### Requirement: Cabecera formal del informe
El informe SHALL comenzar con una cabecera que muestra a la izquierda el icono y el nombre de la aplicación, y a la derecha el título «Informe de inventario», el nombre del almacén, el alcance, la fecha y hora de generación en formato regional español y el nombre de quien lo genera. El informe de una caja SHALL añadir su identificación con la ruta, el código corto y el QR de la caja.

#### Scenario: Cabecera de informe de almacén
- **WHEN** un Administrador genera el informe del almacén
- **THEN** la cabecera muestra el icono y el nombre de la aplicación a la izquierda y, a la derecha, el título, el almacén, «Almacén completo», la fecha y hora de generación y su nombre, nunca identificadores internos.

#### Scenario: Identificación de caja con QR
- **GIVEN** la aplicación servida por HTTPS
- **WHEN** un Administrador genera el informe de una caja
- **THEN** el informe muestra la ruta de la caja, su código corto y un QR que abre esa caja, generado sin enviar su token a servicios externos.

#### Scenario: Informe de caja sin HTTPS
- **GIVEN** la aplicación servida por HTTP
- **WHEN** un Administrador genera el informe de una caja
- **THEN** el informe muestra la ruta y el código corto sin QR, e indica que el QR requiere HTTPS.

### Requirement: Resumen del alcance
El informe SHALL mostrar tras la cabecera un resumen con el número de cajas, el número de artículos y las unidades totales del alcance generado.

#### Scenario: Resumen calculado
- **GIVEN** un alcance con 3 cajas y 5 artículos que suman 12 unidades
- **WHEN** se genera el informe
- **THEN** el resumen muestra 3 cajas, 5 artículos y 12 unidades.

### Requirement: Contenido agrupado por caja
El informe SHALL agrupar los artículos por caja siguiendo el orden del árbol de cajas, encabezando cada grupo con la ruta completa de la caja, y SHALL ordenar los artículos de cada caja alfabéticamente según el orden del español. Una caja sin artículos propios SHALL aparecer con la indicación «Sin artículos».

#### Scenario: Orden de cajas y artículos
- **GIVEN** una caja «Taller» con la subcaja «Tornillos» y artículos «llave» y «Alicates»
- **WHEN** se genera el informe del almacén
- **THEN** «Taller» aparece antes que «Taller › Tornillos» y dentro de «Taller» «Alicates» precede a «llave».

#### Scenario: Caja vacía
- **WHEN** el alcance contiene una caja sin artículos propios
- **THEN** su grupo aparece con su ruta y el texto «Sin artículos».

### Requirement: Card de artículo del informe
Cada artículo SHALL mostrarse en una card con su foto o un marcador «Sin foto», nombre, nota destacada si la tiene, descripción o «Sin descripción», stock, etiquetas y fechas de alta y última modificación. El informe no SHALL incluir alias, favoritos, historial de movimientos ni artículos en la papelera.

#### Scenario: Artículo completo
- **WHEN** el alcance contiene un artículo con foto, nota destacada, descripción, etiquetas y alias
- **THEN** su card muestra foto, nombre, nota, descripción, stock, etiquetas y fechas, y no muestra sus alias.

#### Scenario: Artículo sin foto ni descripción
- **WHEN** un artículo no tiene foto ni descripción
- **THEN** su card muestra el marcador «Sin foto» y el texto «Sin descripción».

#### Scenario: Artículo en la papelera
- **WHEN** una caja del alcance contiene un artículo en la papelera
- **THEN** ese artículo no aparece en el informe ni cuenta en el resumen.

### Requirement: Cajas físicas de medicamentos en el informe
La card de un medicamento SHALL listar sus cajas físicas disponibles ordenadas por caducidad, cada una con su caducidad en mes y año, su nivel de contenido y si está caducada o próxima a caducar. Las cajas físicas retiradas no SHALL aparecer.

#### Scenario: Medicamento con varias cajas físicas
- **GIVEN** un medicamento con una caja física caducada, otra disponible y otra retirada
- **WHEN** se genera el informe
- **THEN** su card lista las dos cajas no retiradas ordenadas por caducidad, marca la caducada y no muestra la retirada.

### Requirement: Vista previa adaptable
La vista previa SHALL mostrar el informe como en el documento, adaptando las cards al ancho disponible sin desplazamiento horizontal ni recortes, y SHALL mostrar estados de carga, de error y de alcance vacío. Debe distinguir un fallo de red de un error de la API.

#### Scenario: Vista previa en móvil
- **WHEN** un Administrador abre el informe en un móvil de 390 o 320 píxeles de ancho
- **THEN** la cabecera, el resumen y las cards se apilan en una columna sin desplazamiento horizontal, y las acciones siguen visibles sin quedar tapadas por la barra inferior.

#### Scenario: Alcance vacío
- **WHEN** el alcance no contiene artículos
- **THEN** la vista previa muestra la cabecera, el resumen a cero y un estado vacío, y permite imprimir.

#### Scenario: Sin conexión
- **WHEN** el informe no puede obtenerse por falta de conexión
- **THEN** la aplicación indica que el informe requiere conexión y ofrece reintentar, sin confundirlo con un error del servidor.

### Requirement: Impresión del informe
La pantalla SHALL ofrecer la acción «Imprimir», que se activa cuando todas las fotos han cargado o fallado, mostrando mientras tanto el progreso de carga. En papel el informe SHALL ocultar la navegación y los controles, disponer las cards en una cuadrícula de 2 columnas, no partir una card entre páginas e imprimir en cada página un pie con la fecha de generación.

#### Scenario: Esperar a las fotos
- **GIVEN** un informe con fotos que aún se están cargando
- **WHEN** el Administrador mira la acción Imprimir
- **THEN** la acción está desactivada y muestra el progreso, y se activa cuando todas las fotos han cargado o fallado.

#### Scenario: Foto no disponible
- **WHEN** la foto de un artículo no puede cargarse
- **THEN** su card muestra «Foto no disponible» y no impide imprimir.

#### Scenario: Documento impreso
- **WHEN** el Administrador imprime el informe o lo guarda como PDF desde el navegador
- **THEN** el documento contiene la cabecera, el resumen y las cards en 2 columnas, sin navegación, botones ni interruptores, sin cards partidas entre páginas y con el pie de fecha en cada página.

#### Scenario: Imprimir desde móvil
- **WHEN** un Administrador pulsa Imprimir en un móvil
- **THEN** se abre el diálogo de impresión o de compartir del sistema con el mismo documento en 2 columnas.

### Requirement: Accesos al informe
La aplicación SHALL ofrecer a los Administradores la entrada «Informes» en la sección Administración, en la barra lateral de escritorio y en «Más» en móvil, que abre el informe del almacén activo, y la acción «Generar informe» en el detalle de cada caja, que abre el informe de esa caja.

#### Scenario: Desde la navegación
- **GIVEN** un Administrador en escritorio o en móvil
- **WHEN** elige Informes en la barra lateral o en Más
- **THEN** se abre la vista previa del informe del almacén activo.

#### Scenario: Desde el detalle de caja
- **GIVEN** un Administrador en el detalle de una caja, en escritorio o en móvil
- **WHEN** pulsa «Generar informe»
- **THEN** se abre la vista previa del informe de esa caja con sus subcajas incluidas.

#### Scenario: Volver desde el informe de caja
- **WHEN** el Administrador sale del informe de una caja con la acción Volver
- **THEN** regresa al detalle de esa caja.
