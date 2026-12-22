from __future__ import annotations

import hashlib
import json
from collections.abc import Iterable
from urllib.parse import unquote, urlsplit

from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.config import settings
from app.models.box import Box
from app.models.box_transfer import BoxTransfer
from app.models.intake_batch import IntakeBatch
from app.models.intake_draft import IntakeDraft
from app.models.item import Item
from app.models.membership import Membership
from app.models.reorganization import ReorganizationPlan, ReorganizationStep
from app.models.stock_movement import StockMovement
from app.models.warehouse import Warehouse
from app.schemas.box_transfer import BoxTransferReviewBlocker, BoxTransferReviewResponse

ACTIVE_BOX_TRANSFER_STATUSES = ("queued", "preparing", "committing")


def load_subtree_boxes(db: Session, warehouse_id: str, root_box_id: str) -> list[Box]:
    box_tree = (
        select(Box.id, Box.parent_box_id)
        .where(Box.id == root_box_id, Box.warehouse_id == warehouse_id)
        .cte(name="box_transfer_tree", recursive=True)
    )
    box_tree = box_tree.union(
        select(Box.id, Box.parent_box_id)
        .join(box_tree, Box.parent_box_id == box_tree.c.id)
        .where(Box.warehouse_id == warehouse_id)
    )
    return list(
        db.scalars(select(Box).join(box_tree, Box.id == box_tree.c.id).order_by(Box.id)).all()
    )


def _subtree_box_id_query(warehouse_id: str, root_box_id: str):
    tree = (
        select(Box.id, Box.parent_box_id)
        .where(Box.id == root_box_id, Box.warehouse_id == warehouse_id)
        .cte(name="box_transfer_tree", recursive=True)
    )
    tree = tree.union(
        select(Box.id, Box.parent_box_id)
        .join(tree, Box.parent_box_id == tree.c.id)
        .where(Box.warehouse_id == warehouse_id)
    )
    return select(tree.c.id)


def _fingerprint(
    *,
    origin_warehouse_id: str,
    destination_warehouse_id: str,
    root_box_id: str,
    boxes: Iterable[Box],
    items: Iterable[Item],
    stock_by_item: dict[str, int],
    intake_snapshot: Iterable[dict[str, str | None]],
    duplicate_top_level_names: Iterable[str],
) -> str:
    snapshot = {
        "origin_warehouse_id": origin_warehouse_id,
        "destination_warehouse_id": destination_warehouse_id,
        "root_box_id": root_box_id,
        "boxes": [
            {
                "id": box.id,
                "parent_box_id": box.parent_box_id,
                "kind": box.kind,
                "is_inbound": box.is_inbound,
                "version": box.version,
                "deleted_at": box.deleted_at.isoformat() if box.deleted_at else None,
            }
            for box in sorted(boxes, key=lambda row: row.id)
        ],
        "items": [
            {
                "id": item.id,
                "box_id": item.box_id,
                "version": item.version,
                "deleted_at": item.deleted_at.isoformat() if item.deleted_at else None,
                "stock": stock_by_item.get(item.id, 0),
                "photo_url": item.photo_url,
            }
            for item in sorted(items, key=lambda row: row.id)
        ],
        "intake": sorted(intake_snapshot, key=lambda row: row["id"] or ""),
        "duplicate_top_level_names": sorted(duplicate_top_level_names),
    }
    canonical = json.dumps(snapshot, ensure_ascii=False, sort_keys=True, separators=(",", ":"))
    return hashlib.sha256(canonical.encode("utf-8")).hexdigest()


def review_box_transfer(
    db: Session,
    *,
    origin_warehouse_id: str,
    root_box_id: str,
    destination_warehouse_id: str,
    current_user_id: str,
    pending_command_entity_ids: Iterable[Iterable[str]] = (),
    ignore_transfer_id: str | None = None,
) -> BoxTransferReviewResponse:
    if origin_warehouse_id == destination_warehouse_id:
        raise ValueError("El destino debe ser otro almacén")

    destination_membership = db.scalar(
        select(Membership).where(
            Membership.warehouse_id == destination_warehouse_id,
            Membership.user_id == current_user_id,
        )
    )
    destination = db.get(Warehouse, destination_warehouse_id)
    if (
        destination is None
        or destination_membership is None
        or destination_membership.role != "administrator"
    ):
        raise PermissionError("Administrator role required in destination warehouse")

    boxes = load_subtree_boxes(db, origin_warehouse_id, root_box_id)
    if not boxes:
        raise LookupError("Box not found")
    root = next(box for box in boxes if box.id == root_box_id)
    box_ids = {box.id for box in boxes}
    box_id_query = _subtree_box_id_query(origin_warehouse_id, root_box_id)
    items = list(
        db.scalars(
            select(Item).where(
                Item.warehouse_id == origin_warehouse_id,
                Item.box_id.in_(box_id_query),
            )
        ).all()
    )
    item_ids = {item.id for item in items}
    item_id_query = select(Item.id).where(
        Item.warehouse_id == origin_warehouse_id,
        Item.box_id.in_(box_id_query),
    )

    stock_by_item = {
        item_id: int(total or 0)
        for item_id, total in db.execute(
            select(StockMovement.item_id, func.coalesce(func.sum(StockMovement.delta), 0))
            .where(
                StockMovement.warehouse_id == origin_warehouse_id,
                StockMovement.item_id.in_(item_id_query),
            )
            .group_by(StockMovement.item_id)
        )
    } if item_ids else {}

    duplicate_names = list(
        db.scalars(
            select(Box.name)
            .where(
                Box.warehouse_id == destination_warehouse_id,
                Box.parent_box_id.is_(None),
                Box.deleted_at.is_(None),
                func.lower(Box.name) == root.name.lower(),
            )
            .order_by(Box.name)
        ).all()
    )

    intake_batch_query = select(IntakeBatch.id).where(
        IntakeBatch.warehouse_id == origin_warehouse_id,
        IntakeBatch.target_box_id.in_(box_id_query),
    )
    intake_drafts = list(
        db.scalars(
            select(IntakeDraft).where(
                IntakeDraft.warehouse_id == origin_warehouse_id,
                IntakeDraft.batch_id.in_(intake_batch_query),
            )
        ).all()
    )
    unsaved_draft_count = sum(draft.created_item_id is None for draft in intake_drafts)
    has_processing_intake = any(draft.status == "processing" for draft in intake_drafts)

    fingerprint = _fingerprint(
        origin_warehouse_id=origin_warehouse_id,
        destination_warehouse_id=destination_warehouse_id,
        root_box_id=root_box_id,
        boxes=boxes,
        items=items,
        stock_by_item=stock_by_item,
        intake_snapshot=[
            {
                "id": draft.id,
                "status": draft.status,
                "created_item_id": draft.created_item_id,
                "updated_at": draft.updated_at.isoformat() if draft.updated_at else None,
            }
            for draft in intake_drafts
        ],
        duplicate_top_level_names=duplicate_names,
    )

    blockers: list[BoxTransferReviewBlocker] = []
    if any(box.is_inbound for box in boxes):
        blockers.append(
            BoxTransferReviewBlocker(
                code="protected_inbound_box",
                message="La caja de entrada protegida no se puede trasladar.",
            )
        )

    if has_processing_intake:
        blockers.append(
            BoxTransferReviewBlocker(
                code="intake_processing",
                message="Espera a que termine el procesamiento de intake antes de trasladar esta caja.",
            )
        )

    active_plans = list(
        db.scalars(
            select(ReorganizationPlan).where(
                ReorganizationPlan.warehouse_id == origin_warehouse_id,
                ReorganizationPlan.status == "active",
            )
        ).all()
    )
    for plan in active_plans:
        plan_affects_subtree = (
            plan.source_box_id in box_ids or plan.destination_box_id in box_ids
        )
        if not plan_affects_subtree:
            affected_refs = [
                ReorganizationStep.source_box_id.in_(box_id_query),
                ReorganizationStep.destination_box_id.in_(box_id_query),
            ]
            affected_refs.append(ReorganizationStep.item_id.in_(item_id_query))
            step_id = db.scalar(
                select(ReorganizationStep.id)
                .where(
                    ReorganizationStep.plan_id == plan.id,
                    or_(*affected_refs),
                )
                .limit(1)
            )
            plan_affects_subtree = step_id is not None
        if plan_affects_subtree:
            blockers.append(
                BoxTransferReviewBlocker(
                    code="active_reorganization",
                    message="Termina o cancela el plan de reorganización antes de trasladar esta caja.",
                    plan_id=plan.id,
                )
            )

    active_transfer_query = select(BoxTransfer).where(
        BoxTransfer.origin_warehouse_id == origin_warehouse_id,
        BoxTransfer.status.in_(ACTIVE_BOX_TRANSFER_STATUSES),
    )
    if ignore_transfer_id is not None:
        active_transfer_query = active_transfer_query.where(BoxTransfer.id != ignore_transfer_id)
    active_transfers = list(db.scalars(active_transfer_query).all())
    overlaps = any(
        transfer.root_box_id in box_ids
        or root_box_id
        in {box.id for box in load_subtree_boxes(db, origin_warehouse_id, transfer.root_box_id)}
        for transfer in active_transfers
    )
    if overlaps:
        blockers.append(
            BoxTransferReviewBlocker(
                code="overlapping_transfer",
                message="Ya hay otro traslado activo que se solapa con esta caja.",
            )
        )

    subtree_media_paths = {
        path
        for item in items
        if (path := _private_media_path(item.photo_url, origin_warehouse_id)) is not None
    }
    shared_media_with_active_transfer = False
    if subtree_media_paths:
        for transfer in active_transfers:
            transfer_box_ids = {
                box.id for box in load_subtree_boxes(db, origin_warehouse_id, transfer.root_box_id)
            }
            if not transfer_box_ids:
                continue
            transfer_box_id_query = _subtree_box_id_query(origin_warehouse_id, transfer.root_box_id)
            active_item_urls = db.scalars(
                select(Item.photo_url).where(
                    Item.warehouse_id == origin_warehouse_id,
                    Item.box_id.in_(transfer_box_id_query),
                    Item.photo_url.is_not(None),
                )
            ).all()
            if any(
                path in subtree_media_paths
                for url in active_item_urls
                if (path := _private_media_path(url, origin_warehouse_id)) is not None
            ):
                shared_media_with_active_transfer = True
                break
    if shared_media_with_active_transfer:
        blockers.append(
            BoxTransferReviewBlocker(
                code="shared_media_active_transfer",
                message="Espera a que termine el otro traslado que comparte una foto con esta caja.",
            )
        )

    subtree_entity_ids = box_ids | item_ids
    pending_count = sum(
        bool(set(entity_ids) & subtree_entity_ids)
        for entity_ids in pending_command_entity_ids
    )
    if pending_count:
        blockers.append(
            BoxTransferReviewBlocker(
                code="pending_offline_commands",
                message="Sincroniza primero los cambios pendientes de este dispositivo.",
            )
        )

    intake_batch_count = db.scalar(select(func.count()).select_from(intake_batch_query.subquery())) or 0
    return BoxTransferReviewResponse(
        origin_warehouse_id=origin_warehouse_id,
        destination_warehouse_id=destination_warehouse_id,
        destination_warehouse_name=destination.name,
        root_box_id=root.id,
        root_box_name=root.name,
        box_count=len(boxes),
        item_count=len(items),
        deleted_item_count=sum(item.deleted_at is not None for item in items),
        photo_count=sum(bool(item.photo_url) for item in items),
        duplicate_top_level_names=duplicate_names,
        intake_batch_count=int(intake_batch_count),
        unsaved_draft_count=int(unsaved_draft_count or 0),
        pending_offline_command_count=pending_count,
        fingerprint=fingerprint,
        blockers=blockers,
        blocked=bool(blockers),
    )


def _private_media_path(photo_url: str | None, warehouse_id: str) -> str | None:
    if not photo_url:
        return None
    path = unquote(urlsplit(photo_url).path or "")
    prefix = f"{settings.media_url_path.rstrip('/')}/{warehouse_id}/"
    return path if path.startswith(prefix) else None
