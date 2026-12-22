import logging
import os
import re
import uuid
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import unquote, urlsplit

from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.intake_draft import IntakeDraft
from app.models.item import Item
from app.models.item_tombstone import ItemTombstone
from app.models.private_media_upload import PrivateMediaUpload
from app.services.item_tombstones import lock_item_tombstone_key

logger = logging.getLogger(__name__)

_SAFE_SEGMENT = re.compile(r"^[A-Za-z0-9_-]+$")
_SAFE_FILE = re.compile(r"^[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp|heic|heif)$", re.IGNORECASE)


@dataclass(frozen=True)
class QuarantinedPhoto:
    warehouse_root: Path
    source_relative_path: tuple[str, ...]
    quarantine_path: Path


def consume_pending_private_media(db: Session, *, warehouse_id: str, photo_url: str | None) -> None:
    if not photo_url:
        return
    path = unquote(urlsplit(photo_url).path or "")
    prefix = f"{settings.media_url_path.rstrip('/')}/{warehouse_id}/"
    if not path.startswith(prefix):
        return
    relative_path = path[len(prefix) :]
    if relative_path:
        db.execute(
            delete(PrivateMediaUpload).where(
                PrivateMediaUpload.warehouse_id == warehouse_id,
                PrivateMediaUpload.relative_path == relative_path,
            )
        )


def _local_photo_path(
    photo_url: str,
    *,
    warehouse_id: str,
    request_base_url: str,
    require_same_origin: bool,
) -> Path | None:
    try:
        if not _SAFE_SEGMENT.fullmatch(warehouse_id):
            return None
        parsed = urlsplit(photo_url)
        base = urlsplit(request_base_url)
        if parsed.query or parsed.fragment or parsed.username or parsed.password:
            return None
        if parsed.scheme or parsed.netloc:
            if parsed.scheme not in {"http", "https"} or not parsed.netloc:
                return None
            if require_same_origin and parsed.netloc.lower() != base.netloc.lower():
                return None
        elif parsed.netloc:
            return None

        raw_path = unquote(parsed.path or "")
        prefix = f"{settings.media_url_path.rstrip('/')}/{warehouse_id}/"
        if not raw_path.startswith(prefix) or "\\" in raw_path or "\x00" in raw_path:
            return None
        relative = raw_path[len(prefix) :]
        parts = tuple(relative.split("/"))
        if len(parts) < 1 or any(not part for part in parts):
            return None
        if not all(_SAFE_SEGMENT.fullmatch(part) for part in parts[:-1]) or not _SAFE_FILE.fullmatch(parts[-1]):
            return None

        media_root = Path(settings.media_root).resolve()
        warehouse_directory = media_root / warehouse_id
        if warehouse_directory.is_symlink():
            return None
        warehouse_root = warehouse_directory.resolve()
        if media_root not in warehouse_root.parents:
            return None
        source = warehouse_root.joinpath(*parts)
        current = warehouse_root
        for part in parts:
            current = current / part
            if current.is_symlink():
                return None
        resolved = source.resolve(strict=True)
        if warehouse_root not in resolved.parents or not resolved.is_file():
            return None
        return resolved
    except (OSError, ValueError):
        return None


def quarantine_item_photo(
    db: Session,
    *,
    warehouse_id: str,
    item_id: str,
    photo_url: str | None,
    request_base_url: str,
) -> QuarantinedPhoto | None:
    if not photo_url or not _SAFE_SEGMENT.fullmatch(item_id):
        return None
    source = _local_photo_path(
        photo_url,
        warehouse_id=warehouse_id,
        request_base_url=request_base_url,
        require_same_origin=True,
    )
    if source is None:
        return None

    item_urls = db.scalars(
        select(Item.photo_url).where(
            Item.warehouse_id == warehouse_id,
            Item.id != item_id,
            Item.photo_url.is_not(None),
        )
    ).all()
    draft_urls = db.scalars(select(IntakeDraft.photo_url).where(IntakeDraft.warehouse_id == warehouse_id)).all()
    for reference_url in (*item_urls, *draft_urls):
        referenced = _local_photo_path(
            reference_url,
            warehouse_id=warehouse_id,
            request_base_url=request_base_url,
            require_same_origin=False,
        )
        if referenced == source:
            logger.info(
                "Retained shared item photo warehouse_id=%s item_id=%s",
                warehouse_id,
                item_id,
            )
            return None

    warehouse_root = (Path(settings.media_root) / warehouse_id).resolve()
    source_relative = tuple(source.relative_to(warehouse_root).parts)
    quarantine_root = warehouse_root / ".purge" / item_id / uuid.uuid4().hex
    quarantine_path = quarantine_root.joinpath(*source_relative)
    quarantine_path.parent.mkdir(parents=True, exist_ok=True)
    try:
        os.replace(source, quarantine_path)
    except OSError:
        if quarantine_path.exists() and not source.exists():
            try:
                source.parent.mkdir(parents=True, exist_ok=True)
                os.replace(quarantine_path, source)
            except OSError:
                logger.exception("Could not restore a photo after quarantine failed path=%s", quarantine_path)
        _remove_empty_quarantine_dirs(quarantine_root)
        raise
    logger.info("Quarantined item photo warehouse_id=%s item_id=%s", warehouse_id, item_id)
    return QuarantinedPhoto(warehouse_root, source_relative, quarantine_path)


def restore_quarantined_photo(photo: QuarantinedPhoto) -> bool:
    if not photo.quarantine_path.exists():
        return True
    source = _safe_restore_target(photo.warehouse_root, photo.source_relative_path)
    if source is None:
        logger.error("Cannot restore quarantined photo outside warehouse path=%s", photo.quarantine_path)
        return False
    try:
        if source.exists():
            logger.error("Cannot restore quarantined photo because source path exists path=%s", source)
            return False
        source.parent.mkdir(parents=True, exist_ok=True)
        os.replace(photo.quarantine_path, source)
        _remove_empty_quarantine_dirs(photo.quarantine_path.parent)
        return True
    except OSError:
        logger.exception("Could not restore quarantined item photo path=%s", photo.quarantine_path)
        return False


def discard_quarantined_photo(photo: QuarantinedPhoto) -> bool:
    try:
        photo.quarantine_path.unlink(missing_ok=True)
        _remove_empty_quarantine_dirs(photo.quarantine_path.parent)
        return True
    except OSError:
        logger.exception("Could not remove quarantined item photo path=%s", photo.quarantine_path)
        return False


def recover_quarantined_item_photos(db: Session, media_root: Path | str | None = None) -> None:
    """Finish committed purges and restore photos staged by transactions that rolled back."""
    root = Path(media_root or settings.media_root).resolve()
    if not root.is_dir():
        return

    for warehouse_root in root.iterdir():
        if warehouse_root.is_symlink() or not warehouse_root.is_dir() or not _SAFE_SEGMENT.fullmatch(warehouse_root.name):
            continue
        purge_root = warehouse_root / ".purge"
        if not purge_root.is_dir() or purge_root.is_symlink():
            continue
        warehouse_id = warehouse_root.name
        for item_dir in list(purge_root.iterdir()):
            if item_dir.is_symlink() or not item_dir.is_dir() or not _SAFE_SEGMENT.fullmatch(item_dir.name):
                continue
            item_id = item_dir.name
            lock_item_tombstone_key(db, warehouse_id, item_id)
            purged = db.get(ItemTombstone, (warehouse_id, item_id)) is not None
            try:
                for operation_dir in list(item_dir.iterdir()):
                    if operation_dir.is_symlink() or not operation_dir.is_dir():
                        continue
                    for directory, subdirs, filenames in os.walk(operation_dir, followlinks=False):
                        current_dir = Path(directory)
                        subdirs[:] = [name for name in subdirs if not (current_dir / name).is_symlink()]
                        for filename in filenames:
                            quarantine_path = current_dir / filename
                            if quarantine_path.is_symlink() or not quarantine_path.is_file():
                                continue
                            relative = quarantine_path.relative_to(operation_dir)
                            parts = tuple(relative.parts)
                            if not parts or not all(_SAFE_SEGMENT.fullmatch(part) for part in parts[:-1]) or not _SAFE_FILE.fullmatch(parts[-1]):
                                logger.warning("Skipping unsafe quarantined photo path=%s", quarantine_path)
                                continue
                            source = _safe_restore_target(warehouse_root, parts)
                            if source is None:
                                logger.warning("Skipping quarantined photo outside warehouse path=%s", quarantine_path)
                                continue
                            if purged:
                                quarantine_path.unlink()
                            elif not source.exists():
                                source.parent.mkdir(parents=True, exist_ok=True)
                                os.replace(quarantine_path, source)
                            else:
                                logger.error("Cannot recover quarantined photo because source exists path=%s", source)
                    _remove_empty_quarantine_dirs(operation_dir)
                _remove_empty_quarantine_dirs(item_dir)
                db.commit()
            except OSError:
                db.rollback()
                logger.exception("Could not recover item photo quarantine warehouse_id=%s item_id=%s", warehouse_id, item_id)


def _remove_empty_quarantine_dirs(start: Path) -> None:
    if start.is_dir() and not start.is_symlink():
        for child in sorted(start.rglob("*"), key=lambda path: len(path.parts), reverse=True):
            if child.is_dir() and not child.is_symlink():
                try:
                    child.rmdir()
                except OSError:
                    pass
    current = start
    while current.name and current.name != ".purge":
        try:
            current.rmdir()
        except OSError:
            break
        current = current.parent
    try:
        current.rmdir()
    except OSError:
        pass


def _safe_restore_target(warehouse_root: Path, parts: tuple[str, ...]) -> Path | None:
    if not parts or not all(_SAFE_SEGMENT.fullmatch(part) for part in parts[:-1]) or not _SAFE_FILE.fullmatch(parts[-1]):
        return None
    target = warehouse_root.joinpath(*parts)
    current = warehouse_root
    for part in parts[:-1]:
        current = current / part
        if current.is_symlink():
            return None
    try:
        resolved_parent = current.resolve(strict=False)
        root = warehouse_root.resolve()
        if resolved_parent != root and root not in resolved_parent.parents:
            return None
    except OSError:
        return None
    return target
