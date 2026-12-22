from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.box import Box
from app.models.item import Item
from app.services.activity import record_activity
from app.services.sync_log import append_change_log

_TRACKED_ITEM_FIELDS = ("name", "description", "highlight_note", "photo_url", "tags", "aliases")


def item_change_payload(item: Item) -> dict:
    return {
        "box_id": item.box_id,
        "name": item.name,
        "description": item.description,
        "highlight_note": item.highlight_note,
        "photo_url": item.photo_url,
        "tags": item.tags or [],
        "aliases": item.aliases or [],
    }


def _record_item_update_activity(
    db: Session,
    *,
    warehouse_id: str,
    actor_user_id: str,
    item: Item,
    previous: dict,
) -> None:
    current = {
        "name": item.name,
        "description": item.description,
        "highlight_note": item.highlight_note,
        "photo_url": item.photo_url,
        "tags": list(item.tags or []),
        "aliases": list(item.aliases or []),
    }
    fields = [field for field in _TRACKED_ITEM_FIELDS if current[field] != previous[field]]
    if fields:
        record_activity(
            db,
            warehouse_id=warehouse_id,
            actor_user_id=actor_user_id,
            event_type="item.updated",
            entity_type="item",
            entity_id=item.id,
            metadata={"name": item.name, "fields": fields},
        )


def ensure_item_move_keeps_box_kind(
    db: Session,
    *,
    warehouse_id: str,
    item: Item,
    target_box: Box,
) -> Box:
    source_box = db.scalar(
        select(Box).where(
            Box.id == item.box_id,
            Box.warehouse_id == warehouse_id,
            Box.deleted_at.is_(None),
        )
    )
    if source_box is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source box not found")
    if source_box.kind != target_box.kind:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Items can only be moved between boxes of the same kind",
        )
    return source_box


def move_item(
    db: Session,
    *,
    warehouse_id: str,
    actor_user_id: str,
    item: Item,
    target_box: Box,
    previous: dict | None = None,
) -> bool:
    """Move one active item and record its activity, version and sync entry in the caller's transaction."""
    if item.warehouse_id != warehouse_id or target_box.warehouse_id != warehouse_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item or box not found")
    if target_box.deleted_at is not None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Box not found")
    if item.box_id == target_box.id:
        return False

    source_box = ensure_item_move_keeps_box_kind(
        db,
        warehouse_id=warehouse_id,
        item=item,
        target_box=target_box,
    )

    old_box_id = item.box_id
    item.box_id = target_box.id
    record_activity(
        db,
        warehouse_id=warehouse_id,
        actor_user_id=actor_user_id,
        event_type="item.moved",
        entity_type="item",
        entity_id=item.id,
        metadata={
            "name": item.name,
            "from_box_id": old_box_id,
            "from_box_name": source_box.name,
            "to_box_id": target_box.id,
            "to_box_name": target_box.name,
        },
    )
    if previous is not None:
        _record_item_update_activity(
            db,
            warehouse_id=warehouse_id,
            actor_user_id=actor_user_id,
            item=item,
            previous=previous,
        )
    item.version += 1
    append_change_log(
        db,
        warehouse_id=warehouse_id,
        entity_type="item",
        entity_id=item.id,
        action="update",
        entity_version=item.version,
        payload=item_change_payload(item),
    )
    return True
