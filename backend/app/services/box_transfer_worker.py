from __future__ import annotations

import hashlib
import logging
import os
import re
import shutil
import tempfile
from datetime import UTC, datetime
from pathlib import Path, PurePosixPath
from urllib.parse import unquote, urlsplit

from sqlalchemy import delete, func, insert, literal, or_, select, update
from sqlalchemy.orm import Session

from app.core.config import settings
from app.db.session import SessionLocal
from app.models.activity_event import ActivityEvent
from app.models.box import Box
from app.models.box_transfer import BoxTransfer, TransferredEntityMarker
from app.models.intake_batch import IntakeBatch
from app.models.intake_draft import IntakeDraft, IntakeDraftMedicationBox
from app.models.item import Item
from app.models.item_favorite import ItemFavorite
from app.models.item_tombstone import ItemTombstone
from app.models.medication_box import MedicationBox
from app.models.membership import Membership
from app.models.private_media_upload import PrivateMediaUpload
from app.models.stock_movement import StockMovement
from app.models.stock_set_command import StockSetCommand
from app.models.sync_conflict import SyncConflict
from app.schemas.box_transfer import BoxTransferReviewResponse
from app.services.activity import record_activity
from app.services.box_transfer import (
    ACTIVE_BOX_TRANSFER_STATUSES,
    load_subtree_boxes,
    review_box_transfer,
)
from app.services.box_transfer_guard import lock_warehouses
from app.services.sync_log import append_change_log

logger = logging.getLogger(__name__)

_SAFE_SEGMENT = re.compile(r"^[A-Za-z0-9_-]+$")
_SAFE_FILE = re.compile(r"^[A-Za-z0-9_-]+\.(?:jpg|jpeg|png|webp|heic|heif)$", re.IGNORECASE)


class BoxTransferWorkerError(RuntimeError):
    def __init__(self, message: str, *, public_message: str | None = None):
        super().__init__(message)
        self.public_message = public_message or message


def utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def process_box_transfer(transfer_id: str) -> None:
    """Resume one persisted transfer through preparation, commit, and media cleanup."""
    try:
        state = _begin_or_resume(transfer_id)
        if state is None:
            return
        if state == "cleanup":
            _cleanup_old_sources(transfer_id)
            return

        _prepare_transfer_media(transfer_id)
        _set_committing(transfer_id)
        committed = _commit_transfer(transfer_id)
        if committed:
            try:
                _cleanup_old_sources(transfer_id)
            except Exception:
                logger.exception("Transfer completed but private media cleanup needs retry transfer_id=%s", transfer_id)
    except BoxTransferWorkerError as exc:
        if _mark_failed(transfer_id, exc.public_message):
            _cleanup_transfer_copies(transfer_id)
        logger.warning("Box transfer failed transfer_id=%s reason=%s", transfer_id, exc)
    except Exception:
        logger.exception("Unexpected box transfer failure transfer_id=%s", transfer_id)
        if _mark_failed(transfer_id, "El traslado no se pudo completar. Revisa el error y vuelve a revisar la caja."):
            _cleanup_transfer_copies(transfer_id)


def _begin_or_resume(transfer_id: str) -> str | None:
    with SessionLocal() as db:
        candidate = db.get(BoxTransfer, transfer_id)
        if candidate is None:
            return None
        if candidate.status == "completed":
            return "cleanup" if candidate.media_cleanup_completed_at is None else None
        if candidate.status not in ACTIVE_BOX_TRANSFER_STATUSES:
            return None
        _lock_transfer_warehouses(db, candidate)
        transfer = db.scalar(
            select(BoxTransfer).where(BoxTransfer.id == transfer_id).with_for_update()
        )
        if transfer is None or transfer.status not in ACTIVE_BOX_TRANSFER_STATUSES:
            db.rollback()
            return None
        _require_transfer_admins(db, transfer)
        review = _fresh_review(db, transfer)
        if transfer.status == "queued" or not transfer.media_manifest_json:
            manifest, photo_total = _build_media_manifest(db, transfer)
            transfer.media_manifest_json = manifest
            transfer.total_boxes = review.box_count
            transfer.prepared_boxes = review.box_count
            transfer.total_items = review.item_count
            transfer.prepared_items = review.item_count
            transfer.total_photos = photo_total
            transfer.prepared_photos = 0
        if transfer.started_at is None:
            transfer.started_at = utcnow()
        transfer.status = "preparing"
        transfer.error_message = None
        db.commit()
        return "active"


def _lock_transfer_warehouses(db: Session, transfer: BoxTransfer) -> None:
    warehouse_ids = {transfer.origin_warehouse_id, transfer.destination_warehouse_id}
    if lock_warehouses(db, warehouse_ids) != warehouse_ids:
        raise BoxTransferWorkerError(
            "A warehouse was deleted before transfer completion",
            public_message="Uno de los almacenes ya no está disponible. El traslado no se aplicó.",
        )


def _require_transfer_admins(db: Session, transfer: BoxTransfer) -> None:
    memberships = db.scalars(
        select(Membership)
        .where(
            Membership.user_id == transfer.requested_by_user_id,
            Membership.warehouse_id.in_((transfer.origin_warehouse_id, transfer.destination_warehouse_id)),
        )
        .order_by(Membership.warehouse_id)
        .with_for_update()
    ).all()
    roles = {row.warehouse_id: row.role for row in memberships}
    if any(roles.get(warehouse_id) != "administrator" for warehouse_id in (
        transfer.origin_warehouse_id,
        transfer.destination_warehouse_id,
    )):
        raise BoxTransferWorkerError(
            "Requester administrator role was revoked",
            public_message="La persona solicitante ya no es Administradora en ambos almacenes. Revisa el traslado de nuevo.",
        )


def _fresh_review(db: Session, transfer: BoxTransfer) -> BoxTransferReviewResponse:
    review = review_box_transfer(
        db,
        origin_warehouse_id=transfer.origin_warehouse_id,
        root_box_id=transfer.root_box_id,
        destination_warehouse_id=transfer.destination_warehouse_id,
        current_user_id=transfer.requested_by_user_id,
        ignore_transfer_id=transfer.id,
    )
    if review.blocked:
        raise BoxTransferWorkerError(
            "Review blockers appeared before transfer commit",
            public_message="La caja cambió mientras se preparaba el traslado. Revisa de nuevo antes de reintentar.",
        )
    if review.fingerprint != transfer.review_fingerprint:
        raise BoxTransferWorkerError(
            "Transfer review fingerprint changed",
            public_message="La caja cambió desde la revisión. Revisa de nuevo antes de reintentar.",
        )
    return review


def _subtree_box_id_query(origin_warehouse_id: str, root_box_id: str):
    tree = (
        select(Box.id, Box.parent_box_id)
        .where(Box.id == root_box_id, Box.warehouse_id == origin_warehouse_id)
        .cte(name="box_transfer_tree", recursive=True)
    )
    tree = tree.union(
        select(Box.id, Box.parent_box_id)
        .join(tree, Box.parent_box_id == tree.c.id)
        .where(Box.warehouse_id == origin_warehouse_id)
    )
    return select(tree.c.id)


def _build_media_manifest(db: Session, transfer: BoxTransfer) -> tuple[dict, int]:
    boxes = load_subtree_boxes(db, transfer.origin_warehouse_id, transfer.root_box_id)
    if not boxes:
        raise BoxTransferWorkerError(
            "Transfer root disappeared before preparation",
            public_message="La caja ya no está en el almacén de origen. Revisa el traslado de nuevo.",
        )
    box_id_query = _subtree_box_id_query(transfer.origin_warehouse_id, transfer.root_box_id)
    items = db.scalars(
        select(Item)
        .where(Item.warehouse_id == transfer.origin_warehouse_id, Item.box_id.in_(box_id_query))
        .order_by(Item.id)
    ).all()
    batch_id_query = select(IntakeBatch.id).where(
        IntakeBatch.warehouse_id == transfer.origin_warehouse_id,
        IntakeBatch.target_box_id.in_(box_id_query),
    )
    drafts = db.scalars(
        select(IntakeDraft).where(
            IntakeDraft.warehouse_id == transfer.origin_warehouse_id,
            IntakeDraft.batch_id.in_(batch_id_query),
        )
    ).all()
    source_digests: dict[str, str] = {}
    for photo_url in [item.photo_url for item in items] + [draft.photo_url for draft in drafts]:
        if not photo_url:
            continue
        relative = _relative_local_media_path(photo_url, transfer.origin_warehouse_id)
        if relative is None:
            if _has_origin_media_prefix(photo_url, transfer.origin_warehouse_id):
                raise BoxTransferWorkerError(
                    "Private source photo is missing or unsafe",
                    public_message="No se pudo verificar una foto privada del almacén de origen.",
                )
            continue
        source = _safe_media_path(transfer.origin_warehouse_id, relative, require_exists=True)
        if source is None:
            raise BoxTransferWorkerError(
                "Private source photo is missing or unsafe",
                public_message="No se pudo verificar una foto privada del almacén de origen.",
            )
        source_digests[relative] = _file_digest(source)

    photos: list[dict[str, str | None]] = []
    for item in items:
        if not item.photo_url:
            continue
        source_relative = _relative_local_media_path(item.photo_url, transfer.origin_warehouse_id)
        if source_relative is None:
            if _has_origin_media_prefix(item.photo_url, transfer.origin_warehouse_id):
                raise BoxTransferWorkerError(
                    "Private source photo is missing or unsafe",
                    public_message="No se pudo verificar una foto privada del almacén de origen.",
                )
            photos.append(
                {
                    "item_id": item.id,
                    "source_url": item.photo_url,
                    "destination_url": item.photo_url,
                    "source_relative_path": None,
                    "destination_relative_path": None,
                    "sha256": None,
                }
            )
            continue
        source = _safe_media_path(transfer.origin_warehouse_id, source_relative, require_exists=True)
        if source is None:
            raise BoxTransferWorkerError(
                "Private source photo is missing or unsafe",
                public_message="No se pudo verificar una foto privada del almacén de origen.",
            )
        suffix = source.suffix.lower()
        destination_relative = f"transfers/{transfer.id}/items/{item.id}{suffix}"
        photos.append(
            {
                "item_id": item.id,
                "source_url": item.photo_url,
                "destination_url": _media_url(transfer.destination_warehouse_id, destination_relative),
                "source_relative_path": source_relative,
                "destination_relative_path": destination_relative,
                "sha256": source_digests[source_relative],
            }
        )
    return {
        "photos": photos,
        "source_relative_paths": sorted(source_digests),
        "source_digests": source_digests,
    }, len(photos)


def _prepare_transfer_media(transfer_id: str) -> None:
    with SessionLocal() as db:
        transfer = db.get(BoxTransfer, transfer_id)
        if transfer is None or transfer.status not in ACTIVE_BOX_TRANSFER_STATUSES:
            return
        manifest = transfer.media_manifest_json or {}
        origin_id = transfer.origin_warehouse_id
        destination_id = transfer.destination_warehouse_id
        photo_rows = list(manifest.get("photos") or [])
        current_progress = int(transfer.prepared_photos or 0)
    for index, row in enumerate(photo_rows, start=1):
        source_relative = row.get("source_relative_path")
        destination_relative = row.get("destination_relative_path")
        expected_digest = row.get("sha256")
        if source_relative and destination_relative and expected_digest:
            source = _safe_media_path(origin_id, source_relative, require_exists=True)
            destination = _safe_media_path(destination_id, destination_relative, require_exists=False)
            if source is None or destination is None or _file_digest(source) != expected_digest:
                raise BoxTransferWorkerError(
                    "Private photo changed during transfer preparation",
                    public_message="No se pudo verificar una foto privada del almacén de origen.",
                )
            _copy_verified_photo(source, destination, expected_digest)
        _save_photo_progress(transfer_id, max(current_progress, index))


def _save_photo_progress(transfer_id: str, prepared_photos: int) -> None:
    with SessionLocal() as db:
        transfer = db.scalar(
            select(BoxTransfer).where(BoxTransfer.id == transfer_id).with_for_update()
        )
        if transfer is None or transfer.status not in ACTIVE_BOX_TRANSFER_STATUSES:
            raise BoxTransferWorkerError("Transfer stopped while preparing photos")
        transfer.prepared_photos = min(prepared_photos, transfer.total_photos)
        db.commit()


def _set_committing(transfer_id: str) -> None:
    with SessionLocal() as db:
        candidate = db.get(BoxTransfer, transfer_id)
        if candidate is None or candidate.status == "completed":
            return
        _lock_transfer_warehouses(db, candidate)
        transfer = db.scalar(select(BoxTransfer).where(BoxTransfer.id == transfer_id).with_for_update())
        if transfer is None or transfer.status not in ACTIVE_BOX_TRANSFER_STATUSES:
            raise BoxTransferWorkerError("Transfer stopped before commit")
        _require_transfer_admins(db, transfer)
        _fresh_review(db, transfer)
        manifest = transfer.media_manifest_json or {}
        transfer.prepared_photos = len(manifest.get("photos") or [])
        transfer.prepared_boxes = transfer.total_boxes
        transfer.prepared_items = transfer.total_items
        transfer.status = "committing"
        db.commit()


def _commit_transfer(transfer_id: str) -> bool:
    with SessionLocal() as db:
        candidate = db.get(BoxTransfer, transfer_id)
        if candidate is None or candidate.status == "completed":
            return candidate is not None
        _lock_transfer_warehouses(db, candidate)
        transfer = db.scalar(select(BoxTransfer).where(BoxTransfer.id == transfer_id).with_for_update())
        if transfer is None or transfer.status == "completed":
            db.rollback()
            return transfer is not None
        if transfer.status != "committing":
            raise BoxTransferWorkerError("Transfer was not ready for commit")
        _require_transfer_admins(db, transfer)
        review = _fresh_review(db, transfer)

        boxes = load_subtree_boxes(db, transfer.origin_warehouse_id, transfer.root_box_id)
        if not boxes:
            raise BoxTransferWorkerError(
                "Transfer root disappeared before commit",
                public_message="La caja ya no está en el almacén de origen. Revisa el traslado de nuevo.",
            )
        box_id_query = _subtree_box_id_query(transfer.origin_warehouse_id, transfer.root_box_id)
        items = db.scalars(
            select(Item)
            .where(Item.warehouse_id == transfer.origin_warehouse_id, Item.box_id.in_(box_id_query))
            .order_by(Item.id)
        ).all()
        root = next(box for box in boxes if box.id == transfer.root_box_id)
        item_urls = {row["item_id"]: row["destination_url"] for row in (transfer.media_manifest_json or {}).get("photos", [])}
        photo_source_by_relative = dict((transfer.media_manifest_json or {}).get("source_digests") or {})
        batch_id_query = select(IntakeBatch.id).where(
            IntakeBatch.warehouse_id == transfer.origin_warehouse_id,
            IntakeBatch.target_box_id.in_(box_id_query),
        )
        preserve_photo_urls = _preserve_shared_origin_photos(
            db,
            transfer,
            box_id_query=box_id_query,
            batch_id_query=batch_id_query,
            source_digests=photo_source_by_relative,
        )

        _insert_transfer_markers(db, transfer, box_id_query)
        item_id_query = select(Item.id).where(
            Item.warehouse_id == transfer.origin_warehouse_id,
            Item.box_id.in_(box_id_query),
        )
        _move_activity_events(db, transfer, box_id_query, item_id_query)
        _mark_existing_conflicts_as_transferred(db, transfer, box_id_query, item_id_query)
        _move_stock_and_medication_rows(db, transfer, item_id_query)
        _move_tombstones(db, transfer, item_id_query)
        _keep_destination_favorites_only(db, transfer, item_id_query)
        _update_transfer_photo_grants(db, transfer, photo_source_by_relative)

        _delete_intake_batches(db, batch_id_query)

        for item in items:
            item.photo_url = item_urls.get(item.id, item.photo_url)
            item.warehouse_id = transfer.destination_warehouse_id
        for box in boxes:
            if box.id == transfer.root_box_id:
                box.parent_box_id = None
            box.warehouse_id = transfer.destination_warehouse_id

        _write_sync_changes(db, transfer, boxes, items)
        record_activity(
            db,
            warehouse_id=transfer.origin_warehouse_id,
            actor_user_id=transfer.requested_by_user_id,
            event_type="box.transferred_out",
            entity_type="box",
            entity_id=root.id,
            metadata={"name": root.name},
        )
        record_activity(
            db,
            warehouse_id=transfer.destination_warehouse_id,
            actor_user_id=transfer.requested_by_user_id,
            event_type="box.received",
            entity_type="box",
            entity_id=root.id,
            metadata={"name": root.name, "box_count": len(boxes), "item_count": len(items)},
        )
        manifest = dict(transfer.media_manifest_json or {})
        manifest["origin_preserved_urls"] = preserve_photo_urls
        manifest["source_relative_paths"] = sorted(photo_source_by_relative)
        transfer.media_manifest_json = manifest
        transfer.status = "completed"
        transfer.prepared_boxes = review.box_count
        transfer.prepared_items = review.item_count
        transfer.prepared_photos = review.photo_count
        transfer.error_message = None
        transfer.finished_at = utcnow()
        if not photo_source_by_relative:
            transfer.media_cleanup_completed_at = utcnow()
        db.commit()
        logger.info(
            "Box transfer committed transfer_id=%s origin=%s destination=%s boxes=%s items=%s",
            transfer.id,
            transfer.origin_warehouse_id,
            transfer.destination_warehouse_id,
            len(boxes),
            len(items),
        )
        return True


def _insert_transfer_markers(
    db: Session,
    transfer: BoxTransfer,
    box_ids,
) -> None:
    db.execute(
        insert(TransferredEntityMarker).from_select(
            ["warehouse_id", "entity_type", "entity_id", "entity_name", "transferred_at"],
            select(
                Box.warehouse_id,
                literal("box"),
                Box.id,
                Box.name,
                func.now(),
            ).where(Box.warehouse_id == transfer.origin_warehouse_id, Box.id.in_(box_ids)),
        )
    )
    item_ids = select(Item.id).where(
        Item.warehouse_id == transfer.origin_warehouse_id,
        Item.box_id.in_(box_ids),
    )
    db.execute(
        insert(TransferredEntityMarker).from_select(
            ["warehouse_id", "entity_type", "entity_id", "entity_name", "transferred_at"],
            select(
                Item.warehouse_id,
                literal("item"),
                Item.id,
                Item.name,
                func.now(),
            ).where(Item.warehouse_id == transfer.origin_warehouse_id, Item.id.in_(item_ids)),
        )
    )


def _move_activity_events(db: Session, transfer: BoxTransfer, box_ids, item_ids) -> None:
    predicates = [
        (ActivityEvent.entity_type == "box") & ActivityEvent.entity_id.in_(box_ids),
        ActivityEvent.entity_type.in_(("item", "stock", "medication_box", "favorite"))
        & ActivityEvent.entity_id.in_(item_ids),
    ]
    db.execute(
        update(ActivityEvent)
        .where(ActivityEvent.warehouse_id == transfer.origin_warehouse_id, or_(*predicates))
        .values(warehouse_id=transfer.destination_warehouse_id)
    )


def _mark_existing_conflicts_as_transferred(
    db: Session,
    transfer: BoxTransfer,
    box_ids,
    item_ids,
) -> None:
    predicates = [
        (SyncConflict.entity_type == "box") & SyncConflict.entity_id.in_(box_ids),
        SyncConflict.entity_type.in_(("item", "stock")) & SyncConflict.entity_id.in_(item_ids),
    ]
    db.execute(
        update(SyncConflict)
        .where(SyncConflict.warehouse_id == transfer.origin_warehouse_id, SyncConflict.status == "open", or_(*predicates))
        .values(reason="transferred")
    )


def _move_stock_and_medication_rows(db: Session, transfer: BoxTransfer, item_ids) -> None:
    for model in (StockMovement, StockSetCommand, MedicationBox):
        db.execute(
            update(model)
            .where(model.warehouse_id == transfer.origin_warehouse_id, model.item_id.in_(item_ids))
            .values(warehouse_id=transfer.destination_warehouse_id)
        )


def _move_tombstones(db: Session, transfer: BoxTransfer, item_ids) -> None:
    source_tombstones = ItemTombstone.__table__.alias("transfer_source_tombstone")
    destination_exists = (
        select(literal(1))
        .select_from(ItemTombstone)
        .where(
            ItemTombstone.warehouse_id == transfer.destination_warehouse_id,
            ItemTombstone.item_id == source_tombstones.c.item_id,
        )
        .exists()
    )
    db.execute(
        insert(ItemTombstone)
        .from_select(
            ["warehouse_id", "item_id", "purged_at"],
            select(
                literal(transfer.destination_warehouse_id),
                source_tombstones.c.item_id,
                source_tombstones.c.purged_at,
            )
            .where(
                source_tombstones.c.warehouse_id == transfer.origin_warehouse_id,
                source_tombstones.c.item_id.in_(item_ids),
                ~destination_exists,
            ),
        )
    )
    db.execute(
        delete(ItemTombstone).where(
            ItemTombstone.warehouse_id == transfer.origin_warehouse_id,
            ItemTombstone.item_id.in_(item_ids),
        )
    )


def _keep_destination_favorites_only(db: Session, transfer: BoxTransfer, item_ids) -> None:
    destination_members = select(Membership.user_id).where(
        Membership.warehouse_id == transfer.destination_warehouse_id
    )
    db.execute(
        delete(ItemFavorite).where(
            ItemFavorite.item_id.in_(item_ids),
            ItemFavorite.user_id.not_in(destination_members),
        )
    )


def _update_transfer_photo_grants(db: Session, transfer: BoxTransfer, source_digests: dict[str, str]) -> None:
    if not source_digests:
        return
    paths = sorted(source_digests)
    for offset in range(0, len(paths), 500):
        db.execute(
            delete(PrivateMediaUpload).where(
                PrivateMediaUpload.warehouse_id == transfer.origin_warehouse_id,
                PrivateMediaUpload.relative_path.in_(paths[offset : offset + 500]),
            )
        )


def _delete_intake_batches(db: Session, batch_ids) -> None:
    draft_ids = select(IntakeDraft.id).where(IntakeDraft.batch_id.in_(batch_ids))
    db.execute(delete(IntakeDraftMedicationBox).where(IntakeDraftMedicationBox.draft_id.in_(draft_ids)))
    db.execute(delete(IntakeDraft).where(IntakeDraft.batch_id.in_(batch_ids)))
    db.execute(delete(IntakeBatch).where(IntakeBatch.id.in_(batch_ids)))


def _write_sync_changes(db: Session, transfer: BoxTransfer, boxes: list[Box], items: list[Item]) -> None:
    for index, box in enumerate(boxes, start=1):
        action_payload = {
            "name": box.name,
            "parent_box_id": None if box.id == transfer.root_box_id else box.parent_box_id,
            "is_inbound": box.is_inbound,
            "kind": box.kind,
            "transferred_out": True,
        }
        append_change_log(
            db,
            warehouse_id=transfer.origin_warehouse_id,
            entity_type="box",
            entity_id=box.id,
            action="transferred_out",
            entity_version=box.version,
            payload={"name": box.name},
        )
        append_change_log(
            db,
            warehouse_id=transfer.destination_warehouse_id,
            entity_type="box",
            entity_id=box.id,
            action="create",
            entity_version=box.version,
            payload=action_payload,
        )
        if index % 500 == 0:
            db.flush()
    for index, item in enumerate(items, start=1):
        append_change_log(
            db,
            warehouse_id=transfer.origin_warehouse_id,
            entity_type="item",
            entity_id=item.id,
            action="transferred_out",
            entity_version=item.version,
            payload={"name": item.name},
        )
        append_change_log(
            db,
            warehouse_id=transfer.destination_warehouse_id,
            entity_type="item",
            entity_id=item.id,
            action="create",
            entity_version=item.version,
            payload={
                "name": item.name,
                "box_id": item.box_id,
                "highlight_note": item.highlight_note,
                "deleted_at": item.deleted_at.isoformat() if item.deleted_at else None,
                "photo_url": item.photo_url,
            },
        )
        if index % 500 == 0:
            db.flush()


def _preserve_shared_origin_photos(
    db: Session,
    transfer: BoxTransfer,
    *,
    box_id_query,
    batch_id_query,
    source_digests: dict[str, str],
) -> dict[str, str]:
    if not source_digests:
        return {}
    item_refs = db.scalars(
        select(Item).where(
            Item.warehouse_id == transfer.origin_warehouse_id,
            Item.box_id.not_in(box_id_query),
            Item.photo_url.is_not(None),
        )
    ).all()
    draft_query = select(IntakeDraft).where(
        IntakeDraft.warehouse_id == transfer.origin_warehouse_id,
        IntakeDraft.photo_url.is_not(None),
    )
    draft_query = draft_query.where(IntakeDraft.batch_id.not_in(batch_id_query))
    draft_refs = db.scalars(draft_query).all()

    shared_paths: set[str] = set()
    for row in (*item_refs, *draft_refs):
        relative = _relative_local_media_path(row.photo_url, transfer.origin_warehouse_id)
        if relative in source_digests:
            shared_paths.add(relative)

    preserved_urls: dict[str, str] = {}
    for source_relative in sorted(shared_paths):
        digest = source_digests[source_relative]
        suffix = PurePosixPath(source_relative).suffix.lower()
        hash_part = hashlib.sha256(source_relative.encode("utf-8")).hexdigest()[:32]
        preserved_relative = f"transfers/{transfer.id}/preserved/{hash_part}{suffix}"
        source = _safe_media_path(transfer.origin_warehouse_id, source_relative, require_exists=True)
        target = _safe_media_path(transfer.origin_warehouse_id, preserved_relative, require_exists=False)
        if source is None or target is None or _file_digest(source) != digest:
            raise BoxTransferWorkerError(
                "Shared private photo changed during transfer preparation",
                public_message="No se pudo preservar una foto compartida del almacén de origen.",
            )
        _copy_verified_photo(source, target, digest)
        preserved_url = _media_url(transfer.origin_warehouse_id, preserved_relative)
        preserved_urls[source_relative] = preserved_url
        for row in item_refs:
            if _relative_local_media_path(row.photo_url, transfer.origin_warehouse_id) == source_relative:
                row.photo_url = preserved_url
        for row in draft_refs:
            if _relative_local_media_path(row.photo_url, transfer.origin_warehouse_id) == source_relative:
                row.photo_url = preserved_url
    return preserved_urls


def _cleanup_old_sources(transfer_id: str) -> None:
    with SessionLocal() as db:
        candidate = db.get(BoxTransfer, transfer_id)
        if candidate is None or candidate.status != "completed" or candidate.media_cleanup_completed_at is not None:
            return
        lock_warehouses(db, [candidate.origin_warehouse_id])
        transfer = db.scalar(select(BoxTransfer).where(BoxTransfer.id == transfer_id).with_for_update())
        if transfer is None or transfer.status != "completed" or transfer.media_cleanup_completed_at is not None:
            db.rollback()
            return
        source_paths = list((transfer.media_manifest_json or {}).get("source_relative_paths") or [])
        for relative in source_paths:
            if _has_live_media_reference(db, transfer.origin_warehouse_id, relative):
                raise BoxTransferWorkerError(
                    "Old private media path still has a live origin reference",
                    public_message="La limpieza de una foto compartida se reintentará automáticamente.",
                )
            source = _safe_media_path(transfer.origin_warehouse_id, relative, require_exists=False)
            quarantine_relative = f"transfer-quarantine/{transfer.id}/{relative}"
            quarantine = _safe_media_path(transfer.origin_warehouse_id, quarantine_relative, require_exists=False)
            if source is None or quarantine is None:
                raise BoxTransferWorkerError("Unsafe transfer media cleanup path")
            if source.exists():
                quarantine.parent.mkdir(parents=True, exist_ok=True)
                if quarantine.exists():
                    source.unlink()
                else:
                    os.replace(source, quarantine)
            quarantine.unlink(missing_ok=True)
            _remove_empty_dirs(quarantine.parent)
        transfer.media_cleanup_completed_at = utcnow()
        db.commit()


def _has_live_media_reference(db: Session, warehouse_id: str, relative_path: str) -> bool:
    target_path = f"{settings.media_url_path.rstrip('/')}/{warehouse_id}/{relative_path}"
    item_urls = db.scalars(
        select(Item.photo_url).where(Item.warehouse_id == warehouse_id, Item.photo_url.is_not(None))
    ).all()
    draft_urls = db.scalars(
        select(IntakeDraft.photo_url).where(IntakeDraft.warehouse_id == warehouse_id)
    ).all()
    return any(
        urlsplit(url or "").path == target_path for url in (*item_urls, *draft_urls)
    )


def _mark_failed(transfer_id: str, message: str) -> bool:
    with SessionLocal() as db:
        transfer = db.scalar(select(BoxTransfer).where(BoxTransfer.id == transfer_id).with_for_update())
        if transfer is None or transfer.status not in ACTIVE_BOX_TRANSFER_STATUSES:
            db.rollback()
            return False
        transfer.status = "failed"
        transfer.error_message = message[:500]
        transfer.finished_at = utcnow()
        db.commit()
        return True


def discard_failed_box_transfer(db: Session, transfer: BoxTransfer) -> None:
    if transfer.status != "failed":
        raise BoxTransferWorkerError("Only failed transfers can be discarded")
    _cleanup_transfer_copies(transfer.id)
    db.delete(transfer)
    db.commit()


def _cleanup_transfer_copies(transfer_id: str) -> None:
    with SessionLocal() as db:
        transfer = db.get(BoxTransfer, transfer_id)
        if transfer is None or transfer.status != "failed":
            return
        warehouse_ids = {transfer.origin_warehouse_id, transfer.destination_warehouse_id}
    for warehouse_id in warehouse_ids:
        root = _warehouse_root(warehouse_id, create=False)
        if root is None:
            continue
        transfer_root = root / "transfers" / transfer_id
        if transfer_root.is_symlink():
            continue
        if transfer_root.is_dir():
            shutil.rmtree(transfer_root, ignore_errors=False)


def _relative_local_media_path(photo_url: str | None, warehouse_id: str) -> str | None:
    if not photo_url:
        return None
    path = unquote(urlsplit(photo_url).path or "")
    prefix = f"{settings.media_url_path.rstrip('/')}/{warehouse_id}/"
    if not path.startswith(prefix):
        return None
    relative = path[len(prefix) :]
    if not _safe_relative_path(relative):
        return None
    return relative


def _has_origin_media_prefix(photo_url: str, warehouse_id: str) -> bool:
    return unquote(urlsplit(photo_url).path or "").startswith(
        f"{settings.media_url_path.rstrip('/')}/{warehouse_id}/"
    )


def _safe_relative_path(relative: str) -> bool:
    parts = PurePosixPath(relative).parts
    return bool(parts) and all(_SAFE_SEGMENT.fullmatch(part) for part in parts[:-1]) and bool(_SAFE_FILE.fullmatch(parts[-1]))


def _safe_media_path(warehouse_id: str, relative: str, *, require_exists: bool) -> Path | None:
    if not _safe_relative_path(relative):
        return None
    root = _warehouse_root(warehouse_id, create=not require_exists)
    if root is None:
        return None
    target = root.joinpath(*PurePosixPath(relative).parts)
    current = root
    for part in PurePosixPath(relative).parts:
        current = current / part
        if current.is_symlink():
            return None
    try:
        resolved = target.resolve(strict=require_exists)
    except OSError:
        return None
    if root not in resolved.parents:
        return None
    if require_exists and not resolved.is_file():
        return None
    return resolved


def _warehouse_root(warehouse_id: str, *, create: bool) -> Path | None:
    media_root = Path(settings.media_root).resolve()
    directory = media_root / warehouse_id
    if directory.is_symlink():
        return None
    if create:
        directory.mkdir(parents=True, exist_ok=True)
    elif not directory.is_dir():
        return None
    root = directory.resolve()
    return root if media_root in root.parents else None


def _media_url(warehouse_id: str, relative: str) -> str:
    return f"{settings.media_url_path.rstrip('/')}/{warehouse_id}/{relative}"


def _file_digest(path: Path) -> str:
    digest = hashlib.sha256()
    with path.open("rb") as media_file:
        for chunk in iter(lambda: media_file.read(1024 * 1024), b""):
            digest.update(chunk)
    return digest.hexdigest()


def _copy_verified_photo(source: Path, destination: Path, expected_digest: str) -> None:
    destination.parent.mkdir(parents=True, exist_ok=True)
    if destination.exists() and _file_digest(destination) == expected_digest:
        return
    handle, temporary_name = tempfile.mkstemp(prefix=".transfer-copy-", suffix=destination.suffix, dir=destination.parent)
    os.close(handle)
    temporary = Path(temporary_name)
    try:
        shutil.copy2(source, temporary)
        if _file_digest(temporary) != expected_digest:
            raise BoxTransferWorkerError(
                "Copied private photo failed checksum verification",
                public_message="No se pudo verificar una copia de foto del traslado.",
            )
        os.replace(temporary, destination)
    finally:
        temporary.unlink(missing_ok=True)


def _remove_empty_dirs(start: Path) -> None:
    current = start
    while current.name and current.name not in {"transfer-quarantine", "transfers"}:
        try:
            current.rmdir()
        except OSError:
            return
        current = current.parent
