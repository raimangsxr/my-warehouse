# Guía de textos de la interfaz

Reglas de redacción para todos los textos visibles de my-warehouse: pantallas, botones, avisos, diálogos y estados vacíos. Se aplican a todo código nuevo y a cada pantalla que se rediseñe.

## Tono

- Español de España, con tuteo: «Escribe el nombre», «Has retirado a Luis», nunca «Escriba» ni «usted».
- Frases cortas y directas. Primero lo que ocurre y después, si hace falta, qué puedes hacer.
- Sin jerga técnica: nada de «payload», «force», «sync pull», «HTTP 409» ni nombres de endpoints.
- Mayúscula solo al principio de la frase y en nombres propios y de rol («Administrador», «Contribuidor»).

## Vocabulario común

| Usa | Evita |
| --- | --- |
| artículo | item, elemento (salvo en textos heredados aún sin rediseñar) |
| caja, subcaja | box, contenedor |
| lote, borrador | batch, draft |
| almacén | warehouse |
| papelera, enviar a la papelera, restaurar | trash, borrar (cuando el elemento se puede restaurar) |
| eliminar | borrar definitivamente, purgar (cuando no hay vuelta atrás) |
| miembro, invitación | usuario del warehouse, invite |
| sincronizar, cambios pendientes | push, pull, cola de comandos |
| conflicto | colisión, error de versión |

## Identificadores

- Nombra siempre los elementos por su nombre o código visible: «Garaje (GAR1)», «Luis Pérez», «Compra ferretería».
- No muestres UUID, ids de base de datos ni tokens. Si un elemento no tiene nombre, usa un texto neutro como «Lote sin nombre».
- En una persona sin nombre visible, usa su email.

## Botones y acciones

- Verbo en infinitivo que diga qué ocurre: «Guardar cambios», «Enviar a la papelera», «Retirar», «Crear almacén».
- La acción destructiva repite el verbo de la pregunta del diálogo: «¿Eliminar el lote?» → «Eliminar lote».
- «Cancelar» cierra sin cambios; «Cerrar» cierra algo informativo.
- Los botones solo con icono llevan una etiqueta accesible que nombre la acción y el elemento: «Más acciones para Taladro».

## Avisos

- Éxito e información en estilo neutro o de éxito: «Artículo enviado a la papelera.», «Sin conexión: ajuste de stock en cola para sincronizar.».
- El estilo de error es solo para fallos reales, con un texto comprensible y sin códigos: «No se pudo ajustar el stock.».
- Si la acción se puede revertir, el aviso ofrece «Deshacer».
- Termina los avisos con punto.

## Confirmaciones

- Usa el diálogo de confirmación propio (`ConfirmDialogService`), nunca `confirm()`, `alert()` ni `prompt()`.
- Título en forma de pregunta, mensaje con la consecuencia y el nombre del elemento afectado.
- Si la acción no tiene vuelta atrás, dilo: «Esta acción no se puede deshacer.».

## Estados vacíos y carga

- Un estado vacío explica qué falta y, si puedes, ofrece la acción siguiente: «Sin resultados. Prueba con otro término.».
- Mientras carga, muestra un esqueleto o «Cargando…», no un texto de error.

## Fechas, horas y números

- Formato `es-ES`: «14/12/26, 10:05», «14 de diciembre de 2026», «12.345,5».
- En listas y actividad, prefiere la expresión relativa con el pipe `relativeTime`: «hace 3 días», «ayer», «ahora mismo».
