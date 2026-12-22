import logging
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.api import api_router
from app.core.config import settings
from app.db.session import SessionLocal
from app.services.box_transfer_workers import resume_box_transfers, shutdown_box_transfer_workers
from app.services.item_media import recover_quarantined_item_photos

_LOG_FORMAT = "%(asctime)s %(levelname)s [%(name)s] %(message)s"


def _configure_logging() -> None:
    level_name = settings.log_level.strip().upper()
    level = getattr(logging, level_name, logging.INFO)
    root_logger = logging.getLogger()
    if not root_logger.handlers:
        logging.basicConfig(level=level, format=_LOG_FORMAT)
    root_logger.setLevel(level)


_configure_logging()
logger = logging.getLogger(__name__)

cors_origins = [origin.strip() for origin in settings.cors_origins.split(",") if origin.strip()]
if not cors_origins:
    cors_origins = [settings.frontend_url]
logger.debug("CORS origins configured: %s", cors_origins)

@asynccontextmanager
async def lifespan(_app: FastAPI):
    db = SessionLocal()
    try:
        recover_quarantined_item_photos(db)
    except Exception:
        logger.exception("Could not recover staged item photos during startup")
    finally:
        db.close()
    try:
        resumed = resume_box_transfers()
        if resumed:
            logger.info("Resumed persisted box transfers count=%s", resumed)
    except Exception:
        logger.exception("Could not resume persisted box transfers during startup")
    yield
    shutdown_box_transfer_workers(timeout_seconds=5.0)


app = FastAPI(title=settings.app_name, lifespan=lifespan)
app.add_middleware(
    CORSMiddleware,
    allow_origins=cors_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)
app.include_router(api_router, prefix=settings.api_prefix)

media_root = Path(settings.media_root)
media_root.mkdir(parents=True, exist_ok=True)
@app.middleware("http")
async def protect_media_cache(request, call_next):
    response = await call_next(request)
    is_private_media = request.url.path.startswith(f"{settings.api_prefix}/private-media/")
    is_media_path = is_private_media or request.url.path.startswith(
        f"{settings.media_url_path.rstrip('/')}/"
    )
    if is_media_path:
        if is_private_media and response.status_code in {200, 304}:
            response.headers["Cache-Control"] = "private, no-cache, must-revalidate"
            if "Pragma" in response.headers:
                del response.headers["Pragma"]
        else:
            response.headers["Cache-Control"] = "private, no-store"
            response.headers["Pragma"] = "no-cache"

        vary = {
            value.strip()
            for value in response.headers.get("Vary", "").split(",")
            if value.strip()
        }
        vary.add("Authorization")
        response.headers["Vary"] = ", ".join(sorted(vary, key=str.lower))
    return response
logger.info("API started app=%s api_prefix=%s log_level=%s", settings.app_name, settings.api_prefix, settings.log_level)
logger.debug("Private media root=%s", media_root)


@app.get("/health")
def health() -> dict[str, str]:
    return {"status": "ok"}


@app.get("/version")
def version() -> dict[str, str]:
    return {"version": settings.app_version}
