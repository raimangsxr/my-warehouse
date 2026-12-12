# Tasks

## 1. Componente de detalle compartido

- [x] 1.1 Crear un componente presentacional reutilizable que muestre la foto privada y los campos útiles disponibles; cubrir con pruebas los campos visibles, los valores opcionales ausentes y el stock cero.
- [x] 1.2 Ajustar el contenido para que listas largas de etiquetas y alias sean legibles dentro del viewport; verificar el desbordamiento con pruebas del componente.

## 2. Integración en las vistas de inventario

- [x] 2.1 Integrar el componente en Home y conservar el artículo activo en la vista previa; añadir regresiones para tarjetas y lista que verifiquen hover, fijación con clic, tap/modal y activación/cierre por teclado.
- [x] 2.2 Integrar el componente en el detalle de caja; añadir regresiones para tarjetas y lista que verifiquen hover, fijación con clic, tap/modal y activación/cierre por teclado.

## 3. Verificación de integración

- [x] 3.1 Ejecutar la suite frontend con `npm --prefix frontend run test -- --configuration=ci` y el build con `npm --prefix frontend run build`; confirmar que las vistas Home y detalle de caja muestran el mismo detalle desde tarjetas y lista.
- [x] 3.2 Ejecutar `openspec validate --all --strict` y `git diff --check`; confirmar que el delta spec y las tareas cumplen el esquema.
