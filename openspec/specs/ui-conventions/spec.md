# ui-conventions Specification

## Purpose

Fija las reglas de interfaz comunes a todas las pantallas: respuesta a las acciones, confirmaciones, idioma y formato regional, adaptación a móvil y accesibilidad básica.

## Requirements

### Requirement: Mensajes informativos distinguibles de errores
La interfaz SHALL presentar los mensajes de información y éxito con estilo neutro o de éxito, y reservar el estilo de error para fallos reales.

#### Scenario: Accion completada
- **WHEN** una acción termina correctamente
- **THEN** la interfaz muestra un aviso temporal de éxito o información, nunca en color de error.

#### Scenario: Peticion rechazada
- **WHEN** el servidor rechaza una acción
- **THEN** la interfaz muestra el error con estilo de error y un texto comprensible, sin códigos internos.

### Requirement: Deshacer acciones reversibles
La interfaz SHALL ofrecer «Deshacer» en el aviso de las acciones que el sistema permite revertir, como enviar a la papelera.

#### Scenario: Enviar a la papelera
- **WHEN** una persona envía uno o varios artículos a la papelera
- **THEN** el aviso ofrece «Deshacer» y, si lo pulsa, los elementos se restauran a su caja de origen.

### Requirement: Confirmaciones accesibles
La interfaz SHALL pedir confirmación de acciones destructivas o irreversibles mediante un diálogo propio, accesible por teclado y lector de pantalla, sin diálogos nativos del navegador.

#### Scenario: Accion irreversible
- **WHEN** una persona inicia una acción irreversible, como eliminar un almacén o retirar a un miembro
- **THEN** aparece un diálogo que nombra el elemento afectado, con la acción destructiva diferenciada y el foco inicial en cancelar.

#### Scenario: Sin dialogos nativos
- **WHEN** se ejecutan los recorridos end-to-end de la aplicación
- **THEN** ninguna acción abre `confirm()`, `alert()` ni `prompt()` del navegador.

### Requirement: Idioma y formato regional espanol
La interfaz SHALL usar español de España con tuteo, el vocabulario común artículo, caja, lote y almacén, y formatos de fecha, hora y número `es-ES`.

#### Scenario: Fecha en una lista
- **WHEN** la interfaz muestra una fecha o una hora
- **THEN** usa el formato `es-ES` o una expresión relativa en español, como «hace 3 días».

#### Scenario: Sin identificadores internos
- **WHEN** la interfaz se refiere a un almacén, una caja, un artículo o una persona
- **THEN** muestra su nombre o código visible y no su identificador interno.

### Requirement: Sin desplazamiento horizontal en movil
La interfaz SHALL ajustar todo su contenido al ancho del viewport móvil, desde 320 px, sin desplazamiento horizontal en ninguna pantalla, diálogo u hoja.

#### Scenario: Pantalla movil estrecha
- **GIVEN** un viewport de 320 px de ancho
- **WHEN** se abre cualquier pantalla, diálogo u hoja inferior
- **THEN** el ancho del documento no supera el del viewport y los chips y acciones pasan a varias filas o a rejilla.

### Requirement: Objetivos tactiles y foco accesibles
La interfaz SHALL ofrecer en móvil objetivos táctiles de al menos 44 px, foco visible en todos los controles y una etiqueta accesible en cada control que solo muestra un icono.

#### Scenario: Control solo con icono
- **WHEN** un control muestra únicamente un icono
- **THEN** expone una etiqueta accesible que describe la acción y el elemento afectado.

#### Scenario: Navegacion por teclado
- **WHEN** una persona recorre una pantalla con el tabulador
- **THEN** cada control enfocable muestra un indicador de foco visible.
