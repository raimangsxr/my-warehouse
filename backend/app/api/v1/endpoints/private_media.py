import hashlib
import re
from pathlib import Path

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse, Response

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
    request: Request,
    _membership=Depends(require_warehouse_membership),
) -> Response:
    parts = media_path.split("/")
    if not all(_SAFE_SEGMENT.fullmatch(part) for part in parts[:-1]) or not _SAFE_FILE.fullmatch(parts[-1]):
        raise HTTPException(status_code=404, detail="Media not found")

    warehouse_root = (Path(settings.media_root) / warehouse_id).resolve()
    target = warehouse_root.joinpath(*parts).resolve()
    if warehouse_root not in target.parents or not target.is_file():
        raise HTTPException(status_code=404, detail="Media not found")

    digest = hashlib.sha256()
    with target.open("rb") as media_file:
        for chunk in iter(lambda: media_file.read(1024 * 1024), b""):
            digest.update(chunk)
    etag = f'"{digest.hexdigest()}"'
    headers = {"ETag": etag}
    if _if_none_match(request.headers.get("if-none-match"), etag):
        return Response(status_code=304, headers=headers)

    return FileResponse(target, media_type=_MIME_TYPES[target.suffix.lower()], headers=headers)


def _if_none_match(header: str | None, etag: str) -> bool:
    if not header:
        return False
    return any(
        candidate.strip() == "*" or candidate.strip().removeprefix("W/") == etag
        for candidate in header.split(",")
    )
