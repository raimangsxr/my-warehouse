# Spec Delta

## ADDED Requirements

### Requirement: Editor de borrador utilizable durante reprocesado
El sistema SHALL mantener el editor de borrador desplazable y cerrable mientras se reprocesa por título, SHALL bloquear la edición del borrador hasta que el reprocesado termine y SHALL mostrar el resultado o un error recuperable sin dejar bloqueada la interfaz.

#### Scenario: Reprocesado en móvil
- **WHEN** una persona inicia el reprocesado por título desde el editor de un lote en móvil de 390 o 320 píxeles
- **THEN** ve un indicador de progreso, los campos y acciones de edición del borrador aparecen deshabilitados, y puede desplazarse por el editor y cerrarlo con el botón o el fondo durante la espera y después del resultado.

#### Scenario: Cerrar durante el reprocesado
- **WHEN** la persona cierra el editor mientras el reprocesado sigue en curso
- **THEN** el reprocesado continúa, la tarjeta del borrador en el lote indica que se está procesando y muestra el borrador actualizado al terminar, y al reabrir el editor refleja el estado vigente.

#### Scenario: Fin del reprocesado
- **WHEN** termina el reprocesado con éxito
- **THEN** el editor abierto muestra el borrador actualizado y la edición vuelve a estar disponible.

#### Scenario: Error de reprocesado
- **WHEN** falla el guardado previo o el inicio del reprocesado
- **THEN** aparece un error comprensible, el borrador conserva los datos editados, la edición vuelve a estar disponible y el editor se puede cerrar y reabrir.

#### Scenario: Error después de iniciar el reprocesado
- **WHEN** falla el trabajo de reprocesado después de iniciarse, con el editor abierto o cerrado
- **THEN** la tarjeta del lote y el editor abierto o reabierto muestran el error, dejan de indicar progreso y permiten reintentar sin mantener bloqueada la edición.

#### Scenario: Reprocesado en escritorio
- **WHEN** una persona reprocesa por título desde el panel de escritorio
- **THEN** la acción indica su progreso, bloquea la edición de ese borrador, mantiene la navegación utilizable y termina con el borrador actualizado o un error recuperable.

### Requirement: Selección diferenciada de cámara y galería
El sistema SHALL ofrecer acciones distinguibles «Hacer foto» y «Elegir de galería» en la captura de lotes y en la foto del alta individual de artículo.

#### Scenario: Galería en móvil
- **WHEN** una persona pulsa «Elegir de galería» en un lote o en el alta individual desde un móvil
- **THEN** se abre el selector de imágenes existentes del dispositivo sin abrir directamente la cámara, y en el lote puede añadir una o varias fotos.

#### Scenario: Cámara en móvil
- **WHEN** una persona pulsa «Hacer foto» en un móvil compatible
- **THEN** puede capturar una foto y añadirla al lote o usarla en el alta individual.

#### Scenario: Archivo en escritorio
- **WHEN** una persona pulsa «Elegir de galería» desde un escritorio
- **THEN** puede elegir archivos de imagen y ver su estado de carga o previsualización.

### Requirement: Cantidad directa de borrador normal
El sistema SHALL permitir editar directamente la cantidad de un borrador de artículo normal con un entero entre 1 y 9999, con la misma interacción que la edición directa de stock, sin repetir pulsaciones de incremento.

#### Scenario: Cambiar 1 por 300
- **WHEN** una persona activa el número de cantidad del borrador, escribe 300 y confirma la edición en escritorio o móvil
- **THEN** el borrador muestra 300 y, al guardar el borrador, el artículo se crea con ese stock.

#### Scenario: Valor inválido
- **WHEN** la persona introduce un valor no entero, menor que 1 o mayor que 9999
- **THEN** el sistema indica el rango 1–9999 y no guarda una cantidad inválida.

#### Scenario: Medicamento
- **WHEN** el borrador corresponde a un medicamento con cajas físicas individuales
- **THEN** conserva su edición por cajas físicas y no ofrece una cantidad directa que la contradiga.

#### Scenario: Nota destacada en el borrador
- **WHEN** una persona revisa un borrador de lote
- **THEN** puede escribir una nota destacada opcional, que la IA no rellena, y el artículo guardado la conserva.
