from pathlib import Path
import re

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import FileResponse

from app.api.deps import require_warehouse_membership
from app.core.config import settings

router = APIRouter(prefix="/private-media", tags=["private-media"])

_SAFE_SEGMENT = re.compile(r"^[A-Za-z0-9_-]+$")
_SAFE_FILE = re.compile(r"^[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp|heic|heif)$", re.IGNORECASE)
_MIME_TYPES = {
    ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".png": "image/png",
    ".webp": "image/webp", ".heic": "image/heic", ".heif": "image/heif",
}


@router.get("/{warehouse_id}/{media_path:path}")
def get_private_media(
    warehouse_id: str,
    media_path: str,
    _membership=Depends(require_warehouse_membership),
) -> FileResponse:
    parts = media_path.split("/")
    if not all(_SAFE_SEGMENT.fullmatch(part) for part in parts[:-1]) or not _SAFE_FILE.fullmatch(parts[-1]):
        raise HTTPException(status_code=404, detail="Media not found")

    warehouse_root = (Path(settings.media_root) / warehouse_id).resolve()
    target = warehouse_root.joinpath(*parts).resolve()
    if warehouse_root not in target.parents or not target.is_file():
        raise HTTPException(status_code=404, detail="Media not found")
    return FileResponse(target, media_type=_MIME_TYPES[target.suffix.lower()])
