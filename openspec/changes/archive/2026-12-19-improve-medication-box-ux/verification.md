# Verificación de implementación

- Frontend CI: `npm --prefix frontend test -- --configuration=ci`: 80 archivos y 512 pruebas superadas. Tras los últimos ajustes de estados de error se repitieron las pruebas unitarias afectadas, sin fallos.
- Build: `npm --prefix frontend run build`: superado tras los últimos ajustes.
- Tipos e2e: `npm --prefix frontend run e2e:typecheck`: superado.
- Playwright completo: `npm --prefix frontend run e2e`: 416 pruebas superadas y 28 omitidas por condiciones preexistentes en otros recorridos. Ninguna omisión pertenece al nuevo recorrido de medicamentos.
- Playwright de medicamentos tras los últimos ajustes: `npm --prefix frontend run e2e:test -- medication.e2e.ts`: 6 pruebas superadas, dos recorridos en cada proyecto (escritorio 1440×900, móvil 390×844, móvil compacto 320×640), sin omisiones.
- Backend con PostgreSQL 16 local temporal y `TEST_POSTGRES_URL`: pruebas específicas de cajas y lotes, 14 superadas sin omisiones; suite completa, 199 superadas sin omisiones.
- Ruff: `ruff check backend`: superado.
- Artefactos de versión: `npm --prefix frontend run test:release-version`: 12 pruebas superadas.
- API real: FastAPI y PostgreSQL locales temporales; recorrido manual con Playwright en escritorio 1440×900 y móvil 390×844. Alta de caja, retirada con la caducidad más temprana preseleccionada, detalle sin stepper, cambio de contenido y ausencia de desbordamiento horizontal: superados en ambos tamaños. No se usaron datos de producción.
- Revisión de código: altas y retiradas esperan la respuesta de la API y no se encolan offline; los fallos de red y HTTP se distinguen en diálogos y detalle; selección, máscara, errores y estados tienen controles accesibles por teclado y tacto. El backend y su contrato no cambiaron.
- OpenSpec: `openspec validate --all --strict` y `git diff --check`: superados antes de sincronizar; se repiten después del archivo.
- El change `remove-item-physical-location` sigue activo. La sincronización conserva «ubicación física» en el requisito canónico del panel, para que ese otro change lo modifique en su propio ciclo.
