# my-warehouse

`my-warehouse` es una aplicación web (PWA) para inventariar objetos de garaje, trastero o almacén doméstico con una premisa simple: guardar rápido y encontrar rápido.

Combina cajas jerárquicas, búsqueda potente, QR por caja y ayuda de IA para acelerar el alta de artículos, tanto individual como masiva.

## Qué valor aporta

- Reduce el tiempo de localizar objetos guardados.
- Evita compras duplicadas por no recordar si algo ya existe.
- Mantiene el inventario utilizable incluso con uso móvil y conectividad irregular.
- Permite trabajo colaborativo en el mismo almacén (multiusuario).
- Acelera la carga de inventario con captura por foto y procesamiento asistido por IA.

## Cómo se utiliza la aplicación

1. Crea una cuenta e inicia sesión.
2. Crea o selecciona un almacén.
3. Organiza el árbol de cajas (cajas dentro de cajas) según tu espacio real.
4. Da de alta artículos de una de estas formas:
   - Alta manual.
   - Captura por foto (IA propone datos).
   - Captura masiva por lote para procesar N fotos en paralelo.
5. Revisa y corrige los borradores sugeridos por IA.
6. Asigna los artículos a su caja y confirma.
7. Usa búsqueda o escaneo QR para recuperar cualquier objeto en segundos.

## Features principales

- Inventario por almacenes compartidos (multiusuario sin roles).
- Árbol jerárquico de cajas con navegación clara por ruta.
- QR único por caja para acceso rápido desde móvil.
- Artículos con foto, nombre, descripción, tags, alias, ubicación y favoritos.
- Gestión de stock mediante movimientos (`+/-`) para trazabilidad y mejor sync.
- Búsqueda por texto, tags, alias y ruta de caja.
- Papelera con restauración de elementos borrados.
- Actividad reciente del almacén.
- Flujo de captura por foto con enriquecimiento IA.
- Flujo de captura masiva por lote con:
  - subida de múltiples fotos,
  - procesamiento paralelo en backend,
  - revisión/edición antes de confirmar,
  - reprocesado IA contextual (foto o foto+nombre según cambios del usuario).
- Modo offline-first con sincronización y resolución de conflictos.
- Exportación e importación de datos del almacén.

## Experiencia de uso

- Diseño Material responsive para móvil, tablet y escritorio.
- Operaciones rápidas desde cards/listas (favorito, stock, edición, reproceso).
- Feedback inmediato de acciones con snackbars.
- Flujos optimizados para inventario intensivo (alta unitaria y masiva).

## Stack técnico

- Frontend: Angular + Angular Material (PWA).
- Backend: FastAPI + SQLAlchemy + Alembic.
- Base de datos objetivo: PostgreSQL.
- Integración IA: Gemini (desde backend).

## Ejecutar en local

### Con Docker Compose (recomendado)

```bash
cp .env.example .env   # editar secretos
docker compose up --build
```

- Frontend: `http://localhost:4200` (hot-reload)
- API: `http://localhost:8000/api`
- Health: `http://localhost:8000/health`

Ver `specs/archive/003-dev-docker-setup/quickstart.md` para smoke test y troubleshooting.

### Sin Docker (alternativa)

**Backend** (SQLite por defecto):

```bash
cd backend
python -m venv .venv
source .venv/bin/activate
pip install -e ".[dev]"
pytest -q
uvicorn app.main:app --reload --port 8000
```

Las pruebas de concurrencia e integración con PostgreSQL requieren `TEST_POSTGRES_URL` apuntando a una base de pruebas accesible. Sin esa variable, algunas pruebas se omiten en local; comprueba el resumen de `pytest` y no interpretes esos skips como validación realizada. Si el entorno de pruebas no arranca, identifica el error y la dependencia o configuración que falta antes de continuar. Cuando necesites ayuda para resolverlo, comunica el síntoma y un paso concreto de diagnóstico o reparación; una vez resuelto, vuelve a ejecutar las pruebas pendientes.

**Frontend**:

```bash
cd frontend
npm install
npm start
```

- Frontend: `http://localhost:4200`
- API: `http://localhost:8000`

### Recorridos end-to-end de la interfaz

Los recorridos de `frontend/e2e/` (Playwright) cubren todas las pantallas en escritorio (1440×900), móvil (390×844) y móvil compacto (320×640). Sirven la build de producción con una API simulada y determinista, así que no necesitan backend ni base de datos. También comprueban que no haya desplazamiento horizontal en móvil ni diálogos nativos del navegador.

```bash
cd frontend
npx playwright install chromium   # solo la primera vez
npm run e2e                       # typecheck de los fixtures, build y recorridos
npm run e2e:test -- --project=mobile   # solo los recorridos, sobre la build ya generada
```

Se ejecutan en cada Pull Request (job `Frontend e2e`). Si fallan, el informe, las trazas y las capturas se publican como artefacto `playwright-report`.
### Recuperación de contraseña (SMTP del sistema)

La recuperación de contraseña envía un enlace `FRONTEND_URL/reset-password?token=…`, válido durante 1 hora, al email de la cuenta. La API nunca devuelve el token y responde igual exista o no la cuenta. El envío usa un SMTP del sistema, independiente del SMTP de cada almacén, configurado con variables de entorno:

| Variable | Valor |
|---|---|
| `SYSTEM_SMTP_HOST` | Servidor. Vacío = envío desactivado |
| `SYSTEM_SMTP_PORT` | Puerto (por defecto `587`) |
| `SYSTEM_SMTP_USERNAME` | Usuario (opcional) |
| `SYSTEM_SMTP_PASSWORD` | Contraseña (secreto) |
| `SYSTEM_SMTP_ENCRYPTION` | `starttls` (por defecto), `ssl` o `none` |
| `SYSTEM_SMTP_FROM_ADDRESS` | Remitente. Obligatorio para enviar |
| `SYSTEM_SMTP_FROM_NAME` | Nombre del remitente (opcional) |

- **Docker Compose:** defínelas en `.env`.
- **Kubernetes:** los valores no secretos van en `my-warehouse-config` (`deploy/k8s/configmap.yaml`) y `SYSTEM_SMTP_PASSWORD` en el Secret `my-warehouse-secrets`. Todas las referencias son opcionales.
- **Sin SMTP del sistema:** la solicitud sigue respondiendo con normalidad, pero no se envía nada y el backend registra un aviso. En desarrollo puede usarse un capturador SMTP local (por ejemplo Mailpit en `localhost:1025` con `SYSTEM_SMTP_ENCRYPTION=none`).

## Documentación de producto

La especificación viva del producto está en `specs/contracts/app/contract.md` y `specs/README.md`.
