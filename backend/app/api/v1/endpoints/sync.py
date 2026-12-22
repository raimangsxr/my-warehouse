import logging
import secrets
import uuid
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import (
    get_current_user,
    require_warehouse_administrator,
    require_warehouse_membership,
)
from app.db.session import get_db
from app.models.box import Box
from app.models.change_log import ChangeLog
from app.models.item import Item
from app.models.item_favorite import ItemFavorite
from app.models.item_tombstone import ItemTombstone
from app.models.membership import WAREHOUSE_ROLE_ADMINISTRATOR, Membership
from app.models.processed_command import ProcessedCommand
from app.models.stock_movement import StockMovement
from app.models.stock_set_command import StockSetCommand
from app.models.sync_conflict import SyncConflict
from app.models.user import User
from app.schemas.item import normalize_highlight_note
from app.schemas.sync import (
    SyncChangeEntry,
    SyncConflictResolution,
    SyncConflictResponse,
    SyncPullResponse,
    SyncPushRequest,
    SyncPushResponse,
    SyncResolveRequest,
    SyncResolveResponse,
)
from app.services.activity import record_activity
from app.services.box_codes import coerce_unique_short_code
from app.services.box_transfer_guard import lock_warehouse_for_write, transfer_blocker_for_entities
from app.services.item_media import consume_pending_private_media
from app.services.item_tombstones import lock_item_tombstone_key
from app.services.stock import ensure_initial_stock_movement
from app.services.sync_log import append_change_log, wait_for_committed_change_log

router = APIRouter(prefix="/sync", tags=["sync"])
logger = logging.getLogger(__name__)


def _sync_item_id(command_type: str, entity_id: str | None, payload: dict) -> str | None:
    normalized_type = command_type.strip().lower()
    if normalized_type in {"stock.adjust", "stock.set"} or normalized_type.startswith("item."):
        payload_id = payload.get("id")
        return entity_id or (payload_id if isinstance(payload_id, str) else None)
    return None


def utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _get_box(db: Session, warehouse_id: str, box_id: str, include_deleted: bool = False) -> Box:
    query = select(Box).where(Box.id == box_id, Box.warehouse_id == warehouse_id)
    if not include_deleted:
        query = query.where(Box.deleted_at.is_(None))
    box = db.scalar(query)
    if box is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Box not found")
    return box


def _validate_box_move_kind(
    db: Session,
    warehouse_id: str,
    box: Box,
    new_parent_box_id: str | None,
) -> None:
    if new_parent_box_id is not None and not isinstance(new_parent_box_id, str):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid parent box id")
    active_boxes = db.scalars(
        select(Box).where(Box.warehouse_id == warehouse_id, Box.deleted_at.is_(None))
    ).all()
    boxes_by_id = {node.id: node for node in active_boxes}
    boxes_by_id.setdefault(box.id, box)
    children: dict[str, list[str]] = {}
    for node in active_boxes:
        if node.parent_box_id:
            children.setdefault(node.parent_box_id, []).append(node.id)

    subtree_ids: set[str] = set()
    pending = [box.id]
    while pending:
        node_id = pending.pop()
        if node_id in subtree_ids:
            continue
        subtree_ids.add(node_id)
        pending.extend(children.get(node_id, []))

    if new_parent_box_id in subtree_ids:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Cannot move box into a descendant")

    parent = _get_box(db, warehouse_id, new_parent_box_id) if new_parent_box_id else None
    if parent is not None and parent.kind == "medication" and any(
        boxes_by_id[node_id].kind != "medication" for node_id in subtree_ids
    ):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Medication boxes can only contain medication boxes",
        )
    for parent_id in subtree_ids:
        if boxes_by_id[parent_id].kind == "medication" and any(
            boxes_by_id[child_id].kind != "medication"
            for child_id in children.get(parent_id, [])
            if child_id in subtree_ids
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Medication boxes can only contain medication boxes",
            )


def _get_item(
    db: Session,
    warehouse_id: str,
    item_id: str,
    include_deleted: bool = False,
    for_update: bool = False,
) -> Item:
    query = select(Item).where(Item.id == item_id, Item.warehouse_id == warehouse_id)
    if not include_deleted:
        query = query.where(Item.deleted_at.is_(None))
    if for_update:
        query = query.with_for_update()
    item = db.scalar(query)
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found")
    return item


def _serialize_conflict(conflict: SyncConflict) -> SyncConflictResponse:
    return SyncConflictResponse(
        id=conflict.id,
        warehouse_id=conflict.warehouse_id,
        command_id=conflict.command_id,
        entity_type=conflict.entity_type,
        entity_id=conflict.entity_id,
        base_version=conflict.base_version,
        server_version=conflict.server_version,
        client_payload=conflict.client_payload_json or {},
        reason=conflict.reason,
        status=conflict.status,
        created_at=conflict.created_at,
        resolved_at=conflict.resolved_at,
    )


def _item_payload_without_removed_fields(payload: dict) -> dict:
    if "physical_location" not in payload:
        return payload
    return {key: value for key, value in payload.items() if key != "physical_location"}


def _validated_highlight_note(value: object) -> str | None:
    try:
        return normalize_highlight_note(value)
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc


def _create_or_get_conflict(
    db: Session,
    *,
    warehouse_id: str,
    command_id: str,
    entity_type: str,
    entity_id: str,
    base_version: int | None,
    server_version: int | None,
    client_payload: dict,
    created_by: str,
    reason: str | None = None,
) -> SyncConflict:
    existing = db.scalar(select(SyncConflict).where(SyncConflict.command_id == command_id))
    if existing is not None:
        logger.debug(
            "Sync conflict reused warehouse_id=%s command_id=%s entity_type=%s entity_id=%s",
            warehouse_id,
            command_id,
            entity_type,
            entity_id,
        )
        return existing

    conflict = SyncConflict(
        warehouse_id=warehouse_id,
        command_id=command_id,
        entity_type=entity_type,
        entity_id=entity_id,
        base_version=base_version,
        server_version=server_version,
        client_payload_json=client_payload,
        reason=reason,
        status="open",
        created_by=created_by,
    )
    db.add(conflict)
    db.flush()
    logger.info(
        "Sync conflict created warehouse_id=%s conflict_id=%s command_id=%s entity_type=%s entity_id=%s",
        warehouse_id,
        conflict.id,
        command_id,
        entity_type,
        entity_id,
    )
    return conflict


def _transfer_conflict_scope(command_type: str, entity_id: str | None, payload: dict) -> tuple[str, str, list[str], list[str]]:
    normalized_type = command_type.strip().lower()
    normalized_entity_id = entity_id or payload.get("id")
    if normalized_type.startswith("box."):
        box_ids: list[str] = []
        if isinstance(normalized_entity_id, str):
            box_ids.append(normalized_entity_id)
        for key in ("parent_box_id", "new_parent_box_id"):
            value = payload.get(key)
            if isinstance(value, str):
                box_ids.append(value)
        return "box", str(normalized_entity_id or (box_ids[0] if box_ids else "")), box_ids, []

    item_id = _sync_item_id(normalized_type, entity_id, payload)
    box_ids = []
    if normalized_type == "item.create" or normalized_type == "item.update":
        target_box_id = payload.get("box_id")
        if isinstance(target_box_id, str):
            box_ids.append(target_box_id)
    entity_type = "stock" if normalized_type.startswith("stock.") else "item"
    return entity_type, str(item_id or (box_ids[0] if box_ids else "")), box_ids, [item_id] if item_id else []


def _check_version_conflict(
    db: Session,
    *,
    warehouse_id: str,
    command_id: str,
    entity_type: str,
    entity_id: str,
    base_version: int | None,
    server_version: int,
    client_payload: dict,
    user_id: str,
) -> SyncConflict | None:
    if base_version is None or base_version == server_version:
        return None
    return _create_or_get_conflict(
        db,
        warehouse_id=warehouse_id,
        command_id=command_id,
        entity_type=entity_type,
        entity_id=entity_id,
        base_version=base_version,
        server_version=server_version,
        client_payload=client_payload,
        created_by=user_id,
    )


def _apply_sync_command(
    db: Session,
    *,
    warehouse_id: str,
    user: User,
    command_id: str,
    command_type: str,
    entity_id: str | None,
    base_version: int | None,
    payload: dict,
) -> SyncConflict | None:
    command_type = command_type.strip().lower()
    logger.debug(
        "Applying sync command warehouse_id=%s command_id=%s command_type=%s entity_id=%s base_version=%s",
        warehouse_id,
        command_id,
        command_type,
        entity_id,
        base_version,
    )

    if command_type == "box.create":
        parent_box_id = payload.get("parent_box_id")
        box_kind = payload.get("kind", "normal")
        if not isinstance(box_kind, str) or box_kind not in {"normal", "medication"}:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unsupported box kind")
        if parent_box_id is not None and not isinstance(parent_box_id, str):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid parent box id")
        parent_box = _get_box(db, warehouse_id, parent_box_id) if parent_box_id else None
        if parent_box is not None and parent_box.kind == "medication" and box_kind != "medication":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Medication boxes can only contain medication boxes",
            )
        box_id = entity_id or payload.get("id") or str(uuid.uuid4())
        raw_is_inbound = payload.get("is_inbound", False)
        if not isinstance(raw_is_inbound, bool):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid inbound box flag")
        is_inbound = raw_is_inbound
        if is_inbound and box_kind != "normal":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="The inbound box must be normal",
            )
        if is_inbound:
            existing_inbound = db.scalar(
                select(Box.id).where(
                    Box.warehouse_id == warehouse_id,
                    Box.is_inbound.is_(True),
                    Box.deleted_at.is_(None),
                )
            )
            if existing_inbound is not None and existing_inbound != box_id:
                is_inbound = False

        existing = db.scalar(select(Box).where(Box.id == box_id, Box.warehouse_id == warehouse_id))
        if existing is None:
            box = Box(
                id=box_id,
                warehouse_id=warehouse_id,
                parent_box_id=parent_box_id,
                kind=box_kind,
                name=(payload.get("name") or "Caja Sync").strip(),
                description=payload.get("description"),
                physical_location=payload.get("physical_location"),
                qr_token=payload.get("qr_token") or secrets.token_urlsafe(24),
                short_code=coerce_unique_short_code(db, payload.get("short_code"), exclude_box_id=box_id),
                is_inbound=is_inbound,
                version=1,
            )
            db.add(box)
            db.flush()
        else:
            box = existing
            if box.kind != box_kind or box.parent_box_id != parent_box_id:
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Box command does not match stored box")

        append_change_log(
            db,
            warehouse_id=warehouse_id,
            entity_type="box",
            entity_id=box.id,
            action="create",
            entity_version=box.version,
            payload={
                "name": box.name,
                "parent_box_id": box.parent_box_id,
                "is_inbound": box.is_inbound,
                "kind": box.kind,
            },
        )
        return None

    if command_type in {"box.update", "box.move", "box.delete", "box.restore"}:
        box = _get_box(db, warehouse_id, entity_id or "", include_deleted=True)
        if command_type == "box.update" and "kind" in payload:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Box kind is immutable")
        new_parent: str | None = None
        if command_type == "box.move":
            new_parent = payload.get("new_parent_box_id")
            _validate_box_move_kind(db, warehouse_id, box, new_parent)
        conflict = _check_version_conflict(
            db,
            warehouse_id=warehouse_id,
            command_id=command_id,
            entity_type="box",
            entity_id=box.id,
            base_version=base_version,
            server_version=box.version,
            client_payload=payload,
            user_id=user.id,
        )
        if conflict is not None:
            return conflict

        if command_type == "box.update":
            if "name" in payload and payload["name"] is not None:
                box.name = str(payload["name"]).strip()
            if "description" in payload:
                box.description = payload["description"]
            if "physical_location" in payload:
                box.physical_location = payload["physical_location"]
            box.version += 1
            append_change_log(
                db,
                warehouse_id=warehouse_id,
                entity_type="box",
                entity_id=box.id,
                action="update",
                entity_version=box.version,
                payload=payload,
            )
            return None

        if command_type == "box.move":
            box.parent_box_id = new_parent
            box.version += 1
            append_change_log(
                db,
                warehouse_id=warehouse_id,
                entity_type="box",
                entity_id=box.id,
                action="move",
                entity_version=box.version,
                payload={"new_parent_box_id": new_parent},
            )
            return None

        if command_type == "box.delete":
            if box.deleted_at is None:
                box.deleted_at = utcnow()
                box.version += 1
                append_change_log(
                    db,
                    warehouse_id=warehouse_id,
                    entity_type="box",
                    entity_id=box.id,
                    action="delete",
                    entity_version=box.version,
                )
            return None

        if box.deleted_at is not None:
            box.deleted_at = None
            box.version += 1
            append_change_log(
                db,
                warehouse_id=warehouse_id,
                entity_type="box",
                entity_id=box.id,
                action="restore",
                entity_version=box.version,
            )
        return None

    if command_type == "item.create":
        box_id = payload.get("box_id")
        if not isinstance(box_id, str) or not box_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="item.create requires box_id")
        target_box = _get_box(db, warehouse_id, box_id)
        if target_box.kind == "medication":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Medication items require an initial physical box and cannot be created by sync",
            )

        item_pk = entity_id or payload.get("id") or str(uuid.uuid4())
        existing = db.scalar(select(Item).where(Item.id == item_pk, Item.warehouse_id == warehouse_id))
        if existing is None:
            item = Item(
                id=item_pk,
                warehouse_id=warehouse_id,
                box_id=box_id,
                name=(payload.get("name") or "Item Sync").strip(),
                description=payload.get("description"),
                highlight_note=_validated_highlight_note(payload.get("highlight_note")),
                photo_url=payload.get("photo_url"),
                tags=payload.get("tags") or [],
                aliases=payload.get("aliases") or [],
                version=1,
            )
            db.add(item)
            db.flush()
            consume_pending_private_media(db, warehouse_id=warehouse_id, photo_url=item.photo_url)
        else:
            item = existing
        initial_stock_command_id, created_initial_stock = ensure_initial_stock_movement(
            db,
            warehouse_id=warehouse_id,
            item_id=item.id,
        )

        append_change_log(
            db,
            warehouse_id=warehouse_id,
            entity_type="item",
            entity_id=item.id,
            action="create",
            entity_version=item.version,
            payload={"name": item.name, "box_id": item.box_id, "highlight_note": item.highlight_note},
        )
        if created_initial_stock:
            append_change_log(
                db,
                warehouse_id=warehouse_id,
                entity_type="stock",
                entity_id=item.id,
                action="adjust",
                payload={"delta": 1, "command_id": initial_stock_command_id},
            )
        return None

    if command_type in {"item.update", "item.delete", "item.restore", "item.favorite", "item.unfavorite"}:
        item = _get_item(
            db, warehouse_id, entity_id or "", include_deleted=command_type not in {"item.favorite", "item.unfavorite"}
        )
        target_box: Box | None = None
        if command_type == "item.update" and payload.get("box_id") is not None:
            if not isinstance(payload["box_id"], str):
                raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid item box id")
            source_box = _get_box(db, warehouse_id, item.box_id)
            target_box = _get_box(db, warehouse_id, payload["box_id"])
            if source_box.kind != target_box.kind:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Items can only be moved between boxes of the same kind",
                )

        if command_type in {"item.update", "item.delete", "item.restore"}:
            conflict = _check_version_conflict(
                db,
                warehouse_id=warehouse_id,
                command_id=command_id,
                entity_type="item",
                entity_id=item.id,
                base_version=base_version,
                server_version=item.version,
                client_payload=payload,
                user_id=user.id,
            )
            if conflict is not None:
                return conflict

        if command_type == "item.update":
            if target_box is not None:
                item.box_id = target_box.id
            if "name" in payload and payload["name"] is not None:
                item.name = str(payload["name"]).strip()
            if "description" in payload:
                item.description = payload["description"]
            if "highlight_note" in payload:
                item.highlight_note = _validated_highlight_note(payload["highlight_note"])
            if "photo_url" in payload:
                item.photo_url = payload["photo_url"]
                consume_pending_private_media(db, warehouse_id=warehouse_id, photo_url=item.photo_url)
            if "tags" in payload and payload["tags"] is not None:
                item.tags = payload["tags"]
            if "aliases" in payload and payload["aliases"] is not None:
                item.aliases = payload["aliases"]
            item.version += 1
            append_change_log(
                db,
                warehouse_id=warehouse_id,
                entity_type="item",
                entity_id=item.id,
                action="update",
                entity_version=item.version,
                payload=_item_payload_without_removed_fields(payload),
            )
            return None

        if command_type == "item.delete":
            if item.deleted_at is None:
                item.deleted_at = utcnow()
                item.version += 1
                append_change_log(
                    db,
                    warehouse_id=warehouse_id,
                    entity_type="item",
                    entity_id=item.id,
                    action="delete",
                    entity_version=item.version,
                )
            return None

        if command_type == "item.restore":
            if item.deleted_at is not None:
                _get_box(db, warehouse_id, item.box_id)
                item.deleted_at = None
                item.version += 1
                append_change_log(
                    db,
                    warehouse_id=warehouse_id,
                    entity_type="item",
                    entity_id=item.id,
                    action="restore",
                    entity_version=item.version,
                )
            return None

        existing_favorite = db.scalar(
            select(ItemFavorite).where(ItemFavorite.user_id == user.id, ItemFavorite.item_id == item.id)
        )
        make_favorite = command_type == "item.favorite"
        if make_favorite and existing_favorite is None:
            db.add(ItemFavorite(user_id=user.id, item_id=item.id))
        if (not make_favorite) and existing_favorite is not None:
            db.delete(existing_favorite)
        append_change_log(
            db,
            warehouse_id=warehouse_id,
            entity_type="favorite",
            entity_id=item.id,
            action="set",
            payload={"user_id": user.id, "is_favorite": make_favorite},
        )
        return None

    if command_type == "stock.adjust":
        item = _get_item(db, warehouse_id, entity_id or "")
        item_box = _get_box(db, warehouse_id, item.box_id)
        if item_box.kind == "medication":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Medication stock must be changed with physical box operations",
            )
        prior_set = db.scalar(
            select(StockSetCommand.id).where(
                StockSetCommand.item_id == item.id,
                StockSetCommand.command_id == command_id,
            )
        )
        if prior_set is not None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Command ID belongs to an absolute stock set")
        delta = int(payload.get("delta", 0))
        if delta not in (-1, 1):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="stock.adjust delta must be +1/-1")

        movement = db.scalar(
            select(StockMovement).where(
                StockMovement.item_id == item.id,
                StockMovement.command_id == command_id,
            )
        )
        if movement is None:
            db.add(
                StockMovement(
                    warehouse_id=warehouse_id,
                    item_id=item.id,
                    delta=delta,
                    command_id=command_id,
                    note=payload.get("note"),
                )
            )
            append_change_log(
                db,
                warehouse_id=warehouse_id,
                entity_type="stock",
                entity_id=item.id,
                action="adjust",
                payload={"delta": delta, "command_id": command_id},
            )
        return None

    if command_type == "stock.set":
        item = _get_item(db, warehouse_id, entity_id or "", for_update=True)
        item_box = _get_box(db, warehouse_id, item.box_id)
        if item_box.kind == "medication":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Medication stock must be changed with physical box operations",
            )
        target_stock = payload.get("target_stock")
        expected_stock = payload.get("expected_stock")
        if (
            not isinstance(target_stock, int)
            or isinstance(target_stock, bool)
            or not 0 <= target_stock <= 9999
            or not isinstance(expected_stock, int)
            or isinstance(expected_stock, bool)
            or not 0 <= expected_stock <= 9999
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="stock.set target_stock and expected_stock must be between 0 and 9999",
            )

        existing_set = db.scalar(
            select(StockSetCommand).where(
                StockSetCommand.item_id == item.id,
                StockSetCommand.command_id == command_id,
            )
        )
        if existing_set is not None:
            if existing_set.target_stock != target_stock:
                raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Command ID belongs to another stock target")
            return None

        prior_movement = db.scalar(
            select(StockMovement.id).where(
                StockMovement.item_id == item.id,
                StockMovement.command_id == command_id,
            )
        )
        if prior_movement is not None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Command ID belongs to a stock adjustment")

        current_stock = int(
            db.scalar(
                select(func.coalesce(func.sum(StockMovement.delta), 0)).where(
                    StockMovement.item_id == item.id
                )
            )
            or 0
        )
        if current_stock != expected_stock:
            return _create_or_get_conflict(
                db,
                warehouse_id=warehouse_id,
                command_id=command_id,
                entity_type="stock",
                entity_id=item.id,
                base_version=None,
                server_version=None,
                client_payload=payload,
                created_by=user.id,
            )

        delta = target_stock - current_stock
        db.add(
            StockSetCommand(
                warehouse_id=warehouse_id,
                item_id=item.id,
                command_id=command_id,
                expected_stock=expected_stock,
                target_stock=target_stock,
            )
        )
        if delta:
            db.add(
                StockMovement(
                    warehouse_id=warehouse_id,
                    item_id=item.id,
                    delta=delta,
                    command_id=command_id,
                )
            )
            append_change_log(
                db,
                warehouse_id=warehouse_id,
                entity_type="stock",
                entity_id=item.id,
                action="set",
                payload={
                    "target_stock": target_stock,
                    "expected_stock": expected_stock,
                    "command_id": command_id,
                    "delta": delta,
                },
            )
            record_activity(
                db,
                warehouse_id=warehouse_id,
                actor_user_id=user.id,
                event_type="stock.adjusted",
                entity_type="item",
                entity_id=item.id,
                metadata={"delta": delta, "stock_after": target_stock, "name": item.name},
            )
        return None

    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"Unsupported command type: {command_type}")


@router.post("/push", response_model=SyncPushResponse)
def push_commands(
    payload: SyncPushRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SyncPushResponse:
    logger.info(
        "Sync push requested warehouse_id=%s user_id=%s device_id=%s commands=%s",
        payload.warehouse_id,
        current_user.id,
        payload.device_id,
        len(payload.commands),
    )
    applied_command_ids: list[str] = []
    skipped_command_ids: list[str] = []
    rejected_command_ids: list[str] = []
    conflicts: list[SyncConflictResponse] = []

    # Check membership before taking the item tombstone locks; those locks must precede
    # warehouse write locks so a purge and a stale sync replay keep one lock order.
    membership = require_warehouse_membership(payload.warehouse_id, current_user=current_user, db=db)
    if membership.role != WAREHOUSE_ROLE_ADMINISTRATOR:
        allowed_types = {"stock.adjust", "stock.set", "item.favorite", "item.unfavorite"}
        if any(command.type.strip().lower() not in allowed_types for command in payload.commands):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Command type requires administrator role")

    # Command IDs are global; a foreign retry must not expose another warehouse's conflict.
    for command in payload.commands:
        processed_warehouse = db.scalar(
            select(ProcessedCommand.warehouse_id).where(ProcessedCommand.command_id == command.command_id)
        )
        conflict_warehouse = db.scalar(
            select(SyncConflict.warehouse_id).where(SyncConflict.command_id == command.command_id)
        )
        if any(
            warehouse_id is not None and warehouse_id != payload.warehouse_id
            for warehouse_id in (processed_warehouse, conflict_warehouse)
        ):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Command ID belongs to another warehouse")

    item_ids = sorted(
        {
            item_id
            for command in payload.commands
            if (item_id := _sync_item_id(command.type, command.entity_id, command.payload)) is not None
        }
    )
    for item_id in item_ids:
        lock_item_tombstone_key(db, payload.warehouse_id, item_id)

    # Revalidate membership under the same warehouse lock used by transfer confirmation.
    lock_warehouse_for_write(db, payload.warehouse_id)
    membership = db.scalar(
        select(Membership)
        .where(
            Membership.warehouse_id == payload.warehouse_id,
            Membership.user_id == current_user.id,
        )
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    if membership is None:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No access to warehouse")
    if membership.role != WAREHOUSE_ROLE_ADMINISTRATOR:
        allowed_types = {"stock.adjust", "stock.set", "item.favorite", "item.unfavorite"}
        if any(command.type.strip().lower() not in allowed_types for command in payload.commands):
            raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Command type requires administrator role")

    seen_in_request: set[str] = set()
    for command in payload.commands:
        if command.command_id in seen_in_request:
            skipped_command_ids.append(command.command_id)
            logger.debug("Sync push skipped duplicate-in-request command_id=%s", command.command_id)
            continue
        seen_in_request.add(command.command_id)

        processed = db.scalar(select(ProcessedCommand).where(ProcessedCommand.command_id == command.command_id))
        if processed is not None:
            skipped_command_ids.append(command.command_id)
            logger.debug("Sync push skipped already processed command_id=%s", command.command_id)
            continue

        transfer_entity_type, transfer_entity_id, transfer_box_ids, transfer_item_ids = _transfer_conflict_scope(
            command.type,
            command.entity_id,
            command.payload,
        )
        transfer_blocker = transfer_blocker_for_entities(
            db,
            warehouse_id=payload.warehouse_id,
            box_ids=transfer_box_ids,
            item_ids=transfer_item_ids,
            include_box_descendants=command.type.strip().lower() in {"box.delete", "box.restore"},
        )
        if transfer_blocker is not None:
            reason = "transferred" if transfer_blocker[0] == "transferred" else "transfer_in_progress"
            conflict = _create_or_get_conflict(
                db,
                warehouse_id=payload.warehouse_id,
                command_id=command.command_id,
                entity_type=transfer_entity_type,
                entity_id=transfer_entity_id,
                base_version=command.base_version,
                server_version=None,
                client_payload=command.payload,
                created_by=current_user.id,
                reason=reason,
            )
            conflicts.append(_serialize_conflict(conflict))
            continue

        item_id = _sync_item_id(command.type, command.entity_id, command.payload)
        if item_id and db.get(ItemTombstone, (payload.warehouse_id, item_id)) is not None:
            existing_conflict = db.scalar(select(SyncConflict).where(SyncConflict.command_id == command.command_id))
            if existing_conflict is not None and existing_conflict.status == "open":
                existing_conflict.status = "resolved"
                existing_conflict.resolved_at = utcnow()
                existing_conflict.resolved_by = current_user.id
            db.add(
                ProcessedCommand(
                    command_id=command.command_id,
                    warehouse_id=payload.warehouse_id,
                    user_id=current_user.id,
                    device_id=payload.device_id,
                )
            )
            rejected_command_ids.append(command.command_id)
            # Older clients only remove IDs from applied/skipped/conflicts; keep their queues drainable.
            skipped_command_ids.append(command.command_id)
            logger.info(
                "Sync command rejected for purged item warehouse_id=%s item_id=%s command_id=%s",
                payload.warehouse_id,
                item_id,
                command.command_id,
            )
            continue

        existing_conflict = db.scalar(select(SyncConflict).where(SyncConflict.command_id == command.command_id))
        if existing_conflict is not None:
            conflicts.append(_serialize_conflict(existing_conflict))
            skipped_command_ids.append(command.command_id)
            logger.debug("Sync push skipped existing conflict command_id=%s", command.command_id)
            continue

        conflict = _apply_sync_command(
            db,
            warehouse_id=payload.warehouse_id,
            user=current_user,
            command_id=command.command_id,
            command_type=command.type,
            entity_id=command.entity_id,
            base_version=command.base_version,
            payload=command.payload,
        )
        if conflict is not None:
            conflicts.append(_serialize_conflict(conflict))
            logger.debug("Sync push generated conflict command_id=%s", command.command_id)
            continue

        db.add(
            ProcessedCommand(
                command_id=command.command_id,
                warehouse_id=payload.warehouse_id,
                user_id=current_user.id,
                device_id=payload.device_id,
            )
        )
        applied_command_ids.append(command.command_id)

    db.commit()
    last_seq = (
        db.scalar(select(func.coalesce(func.max(ChangeLog.seq), 0)).where(ChangeLog.warehouse_id == payload.warehouse_id))
        or 0
    )
    logger.info(
        "Sync push completed warehouse_id=%s applied=%s skipped=%s rejected=%s conflicts=%s last_seq=%s",
        payload.warehouse_id,
        len(applied_command_ids),
        len(skipped_command_ids),
        len(rejected_command_ids),
        len(conflicts),
        int(last_seq),
    )
    return SyncPushResponse(
        applied_command_ids=applied_command_ids,
        skipped_command_ids=skipped_command_ids,
        rejected_command_ids=rejected_command_ids,
        conflicts=conflicts,
        last_seq=int(last_seq),
    )


@router.get("/pull", response_model=SyncPullResponse)
def pull_changes(
    warehouse_id: str,
    since_seq: int = 0,
    _membership=Depends(require_warehouse_administrator),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SyncPullResponse:
    logger.debug(
        "Sync pull requested warehouse_id=%s user_id=%s since_seq=%s",
        warehouse_id,
        current_user.id,
        since_seq,
    )
    require_warehouse_administrator(warehouse_id, current_user=current_user, db=db)
    user_id = current_user.id

    wait_for_committed_change_log(db)

    normalized_since_seq = max(0, since_seq)
    change_rows = db.scalars(
        select(ChangeLog)
        .where(ChangeLog.warehouse_id == warehouse_id, ChangeLog.seq > normalized_since_seq)
        .order_by(ChangeLog.seq.asc())
        .limit(501)
    ).all()
    has_more = len(change_rows) > 500
    change_rows = change_rows[:500]

    conflict_rows = db.scalars(
        select(SyncConflict)
        .where(SyncConflict.warehouse_id == warehouse_id, SyncConflict.status == "open")
        .order_by(SyncConflict.created_at.asc())
    ).all()

    last_seq = change_rows[-1].seq if change_rows else normalized_since_seq

    changes = [
        SyncChangeEntry(
            seq=row.seq,
            warehouse_id=row.warehouse_id,
            entity_type=row.entity_type,
            entity_id=row.entity_id,
            action=row.action,
            entity_version=row.entity_version,
            payload=row.payload_json or {},
            created_at=row.created_at,
        )
        for row in change_rows
    ]

    response = SyncPullResponse(
        changes=changes,
        conflicts=[_serialize_conflict(row) for row in conflict_rows],
        last_seq=int(last_seq),
        has_more=has_more,
    )
    # Release the PostgreSQL SHARE lock as soon as the page is materialized.
    db.rollback()
    logger.info(
        "Sync pull completed warehouse_id=%s user_id=%s changes=%s conflicts=%s last_seq=%s has_more=%s",
        warehouse_id,
        user_id,
        len(response.changes),
        len(response.conflicts),
        response.last_seq,
        response.has_more,
    )
    return response


@router.post("/resolve", response_model=SyncResolveResponse)
def resolve_conflict(
    payload: SyncResolveRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> SyncResolveResponse:
    logger.info(
        "Sync resolve requested warehouse_id=%s conflict_id=%s user_id=%s resolution=%s",
        payload.warehouse_id,
        payload.conflict_id,
        current_user.id,
        payload.resolution.value,
    )
    require_warehouse_administrator(payload.warehouse_id, current_user=current_user, db=db)

    conflict = db.scalar(
        select(SyncConflict).where(
            SyncConflict.id == payload.conflict_id,
            SyncConflict.warehouse_id == payload.warehouse_id,
        )
    )
    if conflict is None:
        logger.error(
            "Sync resolve failed: conflict not found warehouse_id=%s conflict_id=%s",
            payload.warehouse_id,
            payload.conflict_id,
        )
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Conflict not found")
    if conflict.status != "open":
        logger.debug("Sync resolve skipped: conflict already resolved conflict_id=%s", conflict.id)
        return SyncResolveResponse(message="Conflict already resolved", conflict=_serialize_conflict(conflict))

    source_payload = payload.payload or conflict.client_payload_json or {}
    if payload.resolution == SyncConflictResolution.keep_client:
        lock_warehouse_for_write(db, payload.warehouse_id)
        referenced_box_ids = [
            value
            for key in ("box_id", "parent_box_id", "new_parent_box_id")
            if isinstance((value := source_payload.get(key)), str)
        ]
        is_box_conflict = conflict.entity_type == "box"
        is_item_conflict = conflict.entity_type in {"item", "stock"}
        transfer_box_ids = [conflict.entity_id] if is_box_conflict else []
        transfer_item_ids = [conflict.entity_id] if is_item_conflict else []
        transfer_box_ids.extend(referenced_box_ids)
        blocker = transfer_blocker_for_entities(
            db,
            warehouse_id=payload.warehouse_id,
            box_ids=transfer_box_ids,
            item_ids=transfer_item_ids,
            include_box_descendants=is_box_conflict,
        )
        if conflict.reason == "transferred" or blocker is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="El elemento se trasladó a otro almacén; el conflicto debe descartarse sin aplicar el cambio offline.",
            )

    if payload.resolution == SyncConflictResolution.keep_server:
        conflict.status = "resolved"
        conflict.resolved_at = utcnow()
        conflict.resolved_by = current_user.id
        db.commit()
        db.refresh(conflict)
        logger.info("Sync conflict resolved with server state conflict_id=%s", conflict.id)
        return SyncResolveResponse(message="Conflict resolved with server state", conflict=_serialize_conflict(conflict))

    if conflict.entity_type == "box":
        box = _get_box(db, payload.warehouse_id, conflict.entity_id, include_deleted=True)
        if "name" in source_payload and source_payload["name"] is not None:
            box.name = str(source_payload["name"]).strip()
        if "description" in source_payload:
            box.description = source_payload["description"]
        if "physical_location" in source_payload:
            box.physical_location = source_payload["physical_location"]
        if "new_parent_box_id" in source_payload:
            new_parent = source_payload["new_parent_box_id"]
            _validate_box_move_kind(db, payload.warehouse_id, box, new_parent)
            box.parent_box_id = new_parent
        box.version += 1
        append_change_log(
            db,
            warehouse_id=payload.warehouse_id,
            entity_type="box",
            entity_id=box.id,
            action="resolve",
            entity_version=box.version,
            payload=source_payload,
        )

    elif conflict.entity_type == "stock":
        item = _get_item(db, payload.warehouse_id, conflict.entity_id, for_update=True)
        item_box = _get_box(db, payload.warehouse_id, item.box_id)
        if item_box.kind == "medication":
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Medication stock must be changed with physical box operations",
            )
        target_stock = source_payload.get("target_stock")
        if (
            not isinstance(target_stock, int)
            or isinstance(target_stock, bool)
            or not 0 <= target_stock <= 9999
        ):
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid target stock")
        current_stock = int(
            db.scalar(
                select(func.coalesce(func.sum(StockMovement.delta), 0)).where(
                    StockMovement.item_id == item.id
                )
            )
            or 0
        )
        existing_set = db.scalar(
            select(StockSetCommand).where(
                StockSetCommand.item_id == item.id,
                StockSetCommand.command_id == conflict.command_id,
            )
        )
        if existing_set is None:
            delta = target_stock - current_stock
            db.add(
                StockSetCommand(
                    warehouse_id=payload.warehouse_id,
                    item_id=item.id,
                    command_id=conflict.command_id,
                    expected_stock=current_stock,
                    target_stock=target_stock,
                )
            )
            if delta:
                db.add(
                    StockMovement(
                        warehouse_id=payload.warehouse_id,
                        item_id=item.id,
                        delta=delta,
                        command_id=conflict.command_id,
                    )
                )
                append_change_log(
                    db,
                    warehouse_id=payload.warehouse_id,
                    entity_type="stock",
                    entity_id=item.id,
                    action="set",
                    payload={
                        "target_stock": target_stock,
                        "expected_stock": current_stock,
                        "command_id": conflict.command_id,
                        "delta": delta,
                    },
                )
                record_activity(
                    db,
                    warehouse_id=payload.warehouse_id,
                    actor_user_id=current_user.id,
                    event_type="stock.adjusted",
                    entity_type="item",
                    entity_id=item.id,
                    metadata={"delta": delta, "stock_after": target_stock, "name": item.name},
                )
    elif conflict.entity_type == "item":
        item = _get_item(db, payload.warehouse_id, conflict.entity_id, include_deleted=True)
        if "box_id" in source_payload and source_payload["box_id"] is not None:
            source_box = _get_box(db, payload.warehouse_id, item.box_id, include_deleted=True)
            target_box = _get_box(db, payload.warehouse_id, source_payload["box_id"])
            if source_box.kind != target_box.kind:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="Items can only be moved between boxes of the same kind",
                )
            item.box_id = source_payload["box_id"]
        if "name" in source_payload and source_payload["name"] is not None:
            item.name = str(source_payload["name"]).strip()
        if "description" in source_payload:
            item.description = source_payload["description"]
        if "highlight_note" in source_payload:
            item.highlight_note = _validated_highlight_note(source_payload["highlight_note"])
        if "photo_url" in source_payload:
            item.photo_url = source_payload["photo_url"]
        if "tags" in source_payload and source_payload["tags"] is not None:
            item.tags = source_payload["tags"]
        if "aliases" in source_payload and source_payload["aliases"] is not None:
            item.aliases = source_payload["aliases"]
        item.version += 1
        append_change_log(
            db,
            warehouse_id=payload.warehouse_id,
            entity_type="item",
            entity_id=item.id,
            action="resolve",
            entity_version=item.version,
            payload=_item_payload_without_removed_fields(source_payload),
        )
    else:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Unsupported conflict entity_type")

    conflict.status = "resolved"
    conflict.resolved_at = utcnow()
    conflict.resolved_by = current_user.id

    db.commit()
    db.refresh(conflict)
    logger.info("Sync conflict resolved conflict_id=%s entity_type=%s", conflict.id, conflict.entity_type)
    return SyncResolveResponse(message="Conflict resolved", conflict=_serialize_conflict(conflict))
