import hashlib
import re
from datetime import UTC, datetime
from pathlib import Path
from urllib.parse import urlsplit

from fastapi import APIRouter, Depends, HTTPException, Request
from fastapi.responses import FileResponse, Response
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import require_warehouse_membership
from app.core.config import settings
from app.db.session import get_db
from app.models.intake_draft import IntakeDraft
from app.models.item import Item
from app.models.private_media_upload import PrivateMediaUpload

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
    membership=Depends(require_warehouse_membership),
    db: Session = Depends(get_db),
) -> Response:
    parts = media_path.split("/")
    if not all(_SAFE_SEGMENT.fullmatch(part) for part in parts[:-1]) or not _SAFE_FILE.fullmatch(parts[-1]):
        raise HTTPException(status_code=404, detail="Media not found")

    warehouse_directory = Path(settings.media_root) / warehouse_id
    if warehouse_directory.is_symlink():
        raise HTTPException(status_code=404, detail="Media not found")
    warehouse_root = warehouse_directory.resolve()
    requested_path = f"{settings.media_url_path.rstrip('/')}/{warehouse_id}/{media_path}"
    item_urls = db.scalars(
        select(Item.photo_url).where(
            Item.warehouse_id == warehouse_id,
            Item.photo_url.is_not(None),
            Item.photo_url.like(f"%{requested_path}"),
        )
    ).all()
    draft_urls = db.scalars(
        select(IntakeDraft.photo_url).where(
            IntakeDraft.warehouse_id == warehouse_id,
            IntakeDraft.photo_url.like(f"%{requested_path}"),
        )
    ).all()
    is_referenced = any(urlsplit(url or "").path == requested_path for url in (*item_urls, *draft_urls))
    upload = db.get(PrivateMediaUpload, (warehouse_id, media_path))
    upload_expiry = upload.expires_at if upload is not None else None
    if upload_expiry is not None and upload_expiry.tzinfo is None:
        upload_expiry = upload_expiry.replace(tzinfo=UTC)
    is_pending_upload = (
        upload is not None
        and upload.uploaded_by == membership.user_id
        and upload_expiry is not None
        and upload_expiry > datetime.now(UTC)
    )
    if not is_referenced and not is_pending_upload:
        raise HTTPException(status_code=404, detail="Media not found")

    current = warehouse_directory
    for part in parts:
        current = current / part
        if current.is_symlink():
            raise HTTPException(status_code=404, detail="Media not found")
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
