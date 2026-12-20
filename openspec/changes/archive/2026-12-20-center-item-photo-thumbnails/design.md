# Design

## Context

Las miniaturas de `item-list`, `item-card` e `item-row` ya usan `object-fit: cover`, cuyo valor predeterminado de posición es el centro. Los paneles `item-detail-panel` e `item-detail-preview` usan `contain`. La API de fotos guarda los bytes recibidos, sin generar una miniatura recortada. Por tanto, el síntoma aún requiere reproducción con una foto de orientación y proporción conocidas; no hay evidencia suficiente para atribuirlo a un único selector CSS.

## Goals / Non-Goals

**Goals:** Identificar la causa real mediante una imagen vertical de referencia y hacer explícito y verificable el encuadre en todas las superficies afectadas, con recorridos de escritorio y móvil.

**Non-Goals:** Modificar los bytes originales, el contrato de fotos o el encuadre de otros dominios.

## Decisions

- Usar una foto de prueba con marcas visibles arriba, centro y abajo. Comparar imagen fuente, miniatura y panel de detalle, incluidas dimensiones renderizadas y estilo calculado. Esto separa un recorte en origen de uno debido al layout. Una inspección solo del CSS no resolvería la aparente contradicción entre el síntoma y los valores actuales.
- Para miniaturas, mantener el marco lleno y fijar explícitamente el centro en ambos ejes; si el layout causa desbordamiento, corregir el contenedor concreto. Para detalles, mantener `contain` y centrar la imagen completa. Cambiar todos los detalles a `cover` perdería información y contradiría su función de inspección.
- Comprobar la orientación EXIF de una foto real afectada solo con una copia de prueba autorizada, si la reproducción sintética no reproduce el defecto. Cualquier necesidad de transformar archivos almacenados o alterar el tratamiento de EXIF exigiría actualizar este change antes de implementar ese alcance.

## Risks / Trade-offs

- [El defecto depende de una foto concreta o de su orientación] → reproducir con referencia marcada y registrar dimensiones/orientación antes de cerrar.
- [Una aserción de estilo pasa aunque la imagen se vea mal] → usar una comprobación visual o de píxeles además del recorrido funcional.
- [La vista móvil usa una fila distinta de la lista de escritorio] → ejecutar los tres proyectos Playwright y verificar sus controles propios.
