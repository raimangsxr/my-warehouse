import uuid
from datetime import UTC, datetime, timedelta
from pathlib import Path

from fastapi import APIRouter, Depends, File, HTTPException, Request, UploadFile, status
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_warehouse_membership
from app.core.config import settings
from app.db.session import get_db
from app.models.private_media_upload import PrivateMediaUpload
from app.models.user import User
from app.schemas.photo import PhotoUploadResponse

router = APIRouter(prefix="/photos", tags=["photos"])

_ALLOWED_CONTENT_TYPES = {
    "image/jpeg": "jpg",
    "image/png": "png",
    "image/webp": "webp",
    "image/heic": "heic",
    "image/heif": "heif",
}
_MAX_UPLOAD_BYTES = 10 * 1024 * 1024


@router.post("/upload", response_model=PhotoUploadResponse, status_code=status.HTTP_201_CREATED)
async def upload_photo(
    request: Request,
    warehouse_id: str,
    file: UploadFile = File(...),
    _membership=Depends(require_warehouse_membership),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> PhotoUploadResponse:
    content_type = (file.content_type or "").lower()
    ext = _ALLOWED_CONTENT_TYPES.get(content_type)
    if not ext:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unsupported image content type")

    warehouse_dir = Path(settings.media_root) / warehouse_id
    warehouse_dir.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid.uuid4()}.{ext}"
    target = warehouse_dir / filename
    size = 0
    try:
        with target.open("xb") as output:
            while chunk := await file.read(min(1024 * 1024, _MAX_UPLOAD_BYTES - size + 1)):
                size += len(chunk)
                if size > _MAX_UPLOAD_BYTES:
                    raise HTTPException(status_code=400, detail="Image exceeds 10MB limit")
                output.write(chunk)
            if size == 0:
                raise HTTPException(status_code=400, detail="Empty file")
    except BaseException:
        target.unlink(missing_ok=True)
        raise

    relative_url = f"{settings.media_url_path.rstrip('/')}/{warehouse_id}/{filename}"
    photo_url = f"{str(request.base_url).rstrip('/')}{relative_url}"
    db.add(
        PrivateMediaUpload(
            warehouse_id=warehouse_id,
            relative_path=filename,
            uploaded_by=current_user.id,
            expires_at=datetime.now(UTC) + timedelta(hours=24),
        )
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        target.unlink(missing_ok=True)
        raise
    return PhotoUploadResponse(
        photo_url=photo_url,
        content_type=content_type,
        size_bytes=size,
    )
