# Spec Delta

## MODIFIED Requirements

### Requirement: Preferencia de vista de articulos
El sistema SHALL mantener la preferencia Cards/Lista en desktop y presentar en movil filas compactas con foto, nombre, ruta y control de stock.

#### Scenario: Pantalla movil
- **WHEN** el usuario consulta articulos en una pantalla movil
- **THEN** la aplicacion presenta filas compactas y muestra artículos en la primera pantalla, sin desplazamiento horizontal.

#### Scenario: Preferencia en escritorio
- **GIVEN** una persona eligió la vista Lista en escritorio
- **WHEN** vuelve a abrir Inicio
- **THEN** la aplicación conserva la vista Lista.

### Requirement: Acciones de articulos accesibles en movil
El sistema SHALL conservar acciones principales visibles y acceso a acciones secundarias sin impedir el desplazamiento vertical nativo.

#### Scenario: Desplazamiento dentro de tarjeta movil
- **WHEN** la persona realiza gesto de scroll vertical sobre una tarjeta
- **THEN** la tarjeta no ejecuta accidentalmente su accion de tap y la pagina se desplaza.

#### Scenario: Acciones desde teclado
- **WHEN** una persona utiliza teclado para navegar acciones de articulo
- **THEN** las acciones siguen etiquetadas y utilizables con foco.

#### Scenario: Gesto sin activar botones
- **WHEN** una persona inicia un deslizamiento horizontal sobre un botón de una fila
- **THEN** al soltar no se ejecuta la acción de ese botón ni se abre el artículo.

## ADDED Requirements

### Requirement: Gestos de fila en la lista movil
La lista móvil de artículos SHALL admitir deslizar a la izquierda para mostrar Mover y Papelera, deslizar a la derecha para alternar favorito y mantener pulsado para iniciar la selección múltiple, con alternativas equivalentes mediante botones.

#### Scenario: Deslizar a la izquierda
- **WHEN** una persona desliza una fila hacia la izquierda más allá del umbral
- **THEN** la fila queda desplazada mostrando Mover y Papelera, y se recoge al tocar fuera o deslizar de vuelta.

#### Scenario: Deslizar a la derecha
- **WHEN** una persona desliza una fila hacia la derecha más allá del umbral
- **THEN** el favorito del artículo se alterna con las reglas de la cola offline y un aviso confirma el cambio.

#### Scenario: Mantener pulsado
- **WHEN** una persona mantiene pulsada una fila medio segundo sin moverla
- **THEN** se activa el modo selección con ese artículo seleccionado.

#### Scenario: Alternativa sin gestos
- **WHEN** una persona no puede o no quiere usar gestos
- **THEN** el detalle del artículo ofrece Mover, Papelera y favorito, y Inicio ofrece «Seleccionar».

### Requirement: Tirar para sincronizar en Inicio
Inicio en móvil SHALL iniciar la sincronización manual cuando la persona tira de la lista hacia abajo desde el principio más allá del umbral, mostrando el progreso.

#### Scenario: Tirar desde arriba
- **GIVEN** la lista de Inicio está al principio
- **WHEN** la persona tira hacia abajo más allá del umbral y suelta
- **THEN** se ejecuta la sincronización manual con las reglas de permisos de la cola y un aviso informa del resultado.

#### Scenario: Tirar sin llegar al umbral
- **WHEN** la persona suelta antes del umbral
- **THEN** no se sincroniza nada.

### Requirement: Volver deslizando y cerrar hojas deslizando
La aplicación móvil SHALL volver a la pantalla anterior al deslizar hacia la derecha una pantalla de detalle, y cerrar una hoja inferior al arrastrarla hacia abajo, siguiendo el dedo durante el gesto.

#### Scenario: Volver desde el detalle
- **WHEN** una persona desliza hacia la derecha el detalle de un artículo más allá del umbral
- **THEN** vuelve a la lista conservando filtros y posición.

#### Scenario: Cerrar una hoja
- **WHEN** una persona arrastra hacia abajo una hoja inferior más allá del umbral
- **THEN** la hoja se cierra sin aplicar cambios no confirmados.
