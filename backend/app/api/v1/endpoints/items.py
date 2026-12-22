import logging
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, Request, status
from sqlalchemy import delete, select, update
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import (
    get_current_user,
    require_warehouse_administrator,
    require_warehouse_membership,
)
from app.core.llm import normalize_model_priority
from app.db.session import get_db
from app.models.box import Box
from app.models.intake_draft import IntakeDraft
from app.models.item import Item
from app.models.item_favorite import ItemFavorite
from app.models.item_tombstone import ItemTombstone
from app.models.llm_setting import LLMSetting
from app.models.medication_box import MedicationBox
from app.models.stock_movement import StockMovement
from app.models.stock_set_command import StockSetCommand
from app.models.sync_conflict import SyncConflict
from app.models.user import User
from app.schemas.common import MessageResponse
from app.schemas.item import (
    ItemBatchAction,
    ItemBatchRequest,
    ItemCreateRequest,
    ItemFavoriteRequest,
    ItemPhotoDraftRequest,
    ItemPhotoDraftResponse,
    ItemResponse,
    ItemUpdateRequest,
    StockAdjustRequest,
    StockSetRequest,
)
from app.services.activity import record_activity
from app.services.box_transfer_guard import assert_transfer_write_allowed
from app.services.inventory_search import item_search_candidate_filter, item_search_relevance
from app.services.item_media import (
    consume_pending_private_media,
    discard_quarantined_photo,
    quarantine_item_photo,
    restore_quarantined_photo,
)
from app.services.item_movement import ensure_item_move_keeps_box_kind, move_item
from app.services.item_tombstones import lock_item_tombstone_key
from app.services.llm_enrichment import generate_item_draft_from_photo, generate_tags_and_aliases
from app.services.medication_expiry import next_expiry_by_item
from app.services.search import normalize_search_text as _normalize_search_text
from app.services.secret_store import decrypt_secret
from app.services.stock import ensure_initial_stock_movement, stock_by_item
from app.services.sync_log import append_change_log

router = APIRouter(prefix="/warehouses/{warehouse_id}/items", tags=["items"])
logger = logging.getLogger(__name__)


def utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _get_active_box(db: Session, warehouse_id: str, box_id: str) -> Box:
    box = db.scalar(
        select(Box).where(
            Box.id == box_id,
            Box.warehouse_id == warehouse_id,
            Box.deleted_at.is_(None),
        )
    )
    if box is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Box not found")
    return box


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


def _stock_map(db: Session, item_ids: list[str]) -> dict[str, int]:
    return stock_by_item(db, item_ids)


def _is_duplicate_stock_command_error(exc: IntegrityError) -> bool:
    constraint_name = getattr(getattr(exc.orig, "diag", None), "constraint_name", None)
    if constraint_name is not None:
        return constraint_name == "uq_stock_movements_item_command"
    return "UNIQUE constraint failed: stock_movements.item_id, stock_movements.command_id" in str(exc.orig)


def _is_duplicate_stock_set_command_error(exc: IntegrityError) -> bool:
    constraint_name = getattr(getattr(exc.orig, "diag", None), "constraint_name", None)
    if constraint_name is not None:
        return constraint_name == "uq_stock_set_commands_item_command"
    return "UNIQUE constraint failed: stock_set_commands.item_id, stock_set_commands.command_id" in str(exc.orig)


def _favorite_set(db: Session, user_id: str, item_ids: list[str]) -> set[str]:
    if not item_ids:
        return set()
    rows = db.scalars(
        select(ItemFavorite.item_id).where(
            ItemFavorite.user_id == user_id,
            ItemFavorite.item_id.in_(item_ids),
        )
    ).all()
    return set(rows)


def _active_boxes_map(db: Session, warehouse_id: str) -> dict[str, Box]:
    boxes = db.scalars(select(Box).where(Box.warehouse_id == warehouse_id, Box.deleted_at.is_(None))).all()
    return {box.id: box for box in boxes}


def _box_path_from_map(boxes_by_id: dict[str, Box], box_id: str) -> list[str]:
    path: list[str] = []
    cursor = box_id
    safe_guard = 0
    while cursor and safe_guard < 128:
        safe_guard += 1
        node = boxes_by_id.get(cursor)
        if node is None:
            break
        path.append(node.name)
        cursor = node.parent_box_id
    path.reverse()
    return path


def _serialize_item(
    boxes_by_id: dict[str, Box],
    item: Item,
    stock: int,
    favorite: bool,
    next_expiry: str | None = None,
) -> ItemResponse:
    box = boxes_by_id.get(item.box_id)
    return ItemResponse(
        id=item.id,
        warehouse_id=item.warehouse_id,
        box_id=item.box_id,
        name=item.name,
        description=item.description,
        highlight_note=item.highlight_note,
        photo_url=item.photo_url,
        tags=item.tags or [],
        aliases=item.aliases or [],
        version=item.version,
        created_at=item.created_at,
        updated_at=item.updated_at,
        deleted_at=item.deleted_at,
        stock=stock,
        box_kind=box.kind if box else "normal",
        next_expiry=next_expiry,
        is_favorite=favorite,
        box_path=_box_path_from_map(boxes_by_id, item.box_id),
        box_is_inbound=bool(box.is_inbound) if box else False,
    )


def _apply_llm_autogen_if_enabled(db: Session, warehouse_id: str, item: Item, *, changed_text: bool) -> None:
    if not changed_text:
        logger.debug(
            "LLM autogen skipped warehouse_id=%s item_id=%s reason=unchanged_text",
            warehouse_id,
            item.id,
        )
        return
    llm_setting = db.scalar(select(LLMSetting).where(LLMSetting.warehouse_id == warehouse_id))
    if llm_setting is None or not llm_setting.api_key_encrypted:
        logger.debug(
            "LLM autogen skipped warehouse_id=%s item_id=%s reason=missing_llm_configuration",
            warehouse_id,
            item.id,
        )
        return

    try:
        api_key = decrypt_secret(llm_setting.api_key_encrypted)
    except Exception:  # noqa: BLE001
        logger.error(
            "LLM autogen skipped warehouse_id=%s item_id=%s reason=api_key_decrypt_failed",
            warehouse_id,
            item.id,
        )
        return

    logger.debug(
        "LLM autogen started warehouse_id=%s item_id=%s language=%s",
        warehouse_id,
        item.id,
        llm_setting.language,
    )
    tags, aliases = generate_tags_and_aliases(
        item.name,
        item.description,
        api_key=api_key,
        output_language=llm_setting.language,
        model_priority=normalize_model_priority(llm_setting.model_priority),
    )
    if llm_setting.auto_tags_enabled:
        item.tags = tags
    if llm_setting.auto_alias_enabled:
        item.aliases = aliases
    logger.info(
        "LLM autogen completed warehouse_id=%s item_id=%s tags=%s aliases=%s",
        warehouse_id,
        item.id,
        len(item.tags or []),
        len(item.aliases or []),
    )


@router.get("", response_model=list[ItemResponse])
def list_items(
    warehouse_id: str,
    q: str | None = None,
    tag: str | None = None,
    favorites_only: bool = False,
    stock_zero: bool = False,
    with_photo: bool | None = None,
    include_deleted: bool = False,
    _membership=Depends(require_warehouse_membership),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[ItemResponse]:
    logger.debug(
        "List items requested warehouse_id=%s user_id=%s q=%s tag=%s favorites_only=%s "
        "stock_zero=%s with_photo=%s include_deleted=%s",
        warehouse_id,
        current_user.id,
        q,
        tag,
        favorites_only,
        stock_zero,
        with_photo,
        include_deleted,
    )
    query = select(Item).where(Item.warehouse_id == warehouse_id)
    if not include_deleted:
        query = query.where(Item.deleted_at.is_(None))

    if with_photo is True:
        query = query.where(Item.photo_url.is_not(None))
    if with_photo is False:
        query = query.where(Item.photo_url.is_(None))

    boxes_by_id = _active_boxes_map(db, warehouse_id)
    box_path_texts: dict[str, str] = {}
    normalized_q: str | None = None
    if q and q.strip():
        normalized_q = _normalize_search_text(q.strip())
        box_path_texts = {
            box_id: _normalize_search_text(" > ".join(_box_path_from_map(boxes_by_id, box_id)))
            for box_id in boxes_by_id
        }
        matching_box_ids = {
            box_id for box_id, path_text in box_path_texts.items() if normalized_q in path_text
        }
        query = query.where(item_search_candidate_filter(normalized_q, matching_box_ids))

    items = db.scalars(query).all()

    if tag and tag.strip():
        normalized_tag = tag.strip().lower()
        items = [
            item
            for item in items
            if any(existing_tag.lower() == normalized_tag for existing_tag in (item.tags or []))
        ]

    if q and q.strip():
        assert normalized_q is not None
        ranked: list[tuple[int, Item]] = []
        for item in items:
            path_text = box_path_texts.get(item.box_id, "")
            score = item_search_relevance(item, normalized_q, path_text)
            if score > 0:
                ranked.append((score, item))
        ranked.sort(key=lambda row: (-row[0], row[1].name.lower(), -row[1].created_at.timestamp()))
        items = [item for _, item in ranked]
    else:
        items = sorted(items, key=lambda item: item.created_at, reverse=True)

    item_ids = [item.id for item in items]
    stocks = _stock_map(db, item_ids)
    favorites = _favorite_set(db, current_user.id, item_ids)
    next_expiries = next_expiry_by_item(db, item_ids)

    serialized = [
        _serialize_item(
            boxes_by_id,
            item,
            stock=stocks.get(item.id, 0),
            favorite=item.id in favorites,
            next_expiry=next_expiries.get(item.id),
        )
        for item in items
    ]

    if favorites_only:
        serialized = [item for item in serialized if item.is_favorite]
    if stock_zero:
        serialized = [item for item in serialized if item.stock == 0]

    logger.debug(
        "List items completed warehouse_id=%s user_id=%s returned=%s",
        warehouse_id,
        current_user.id,
        len(serialized),
    )
    return serialized


@router.post("", response_model=ItemResponse, status_code=status.HTTP_201_CREATED)
def create_item(
    warehouse_id: str,
    payload: ItemCreateRequest,
    _membership=Depends(require_warehouse_membership),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ItemResponse:
    assert_transfer_write_allowed(db, warehouse_id=warehouse_id, box_ids=[payload.box_id])
    logger.debug(
        "Create item requested warehouse_id=%s user_id=%s box_id=%s",
        warehouse_id,
        current_user.id,
        payload.box_id,
    )
    target_box = _get_active_box(db, warehouse_id, payload.box_id)
    if target_box.kind == "medication" and payload.medication_box is None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Medication items require an initial physical box",
        )
    if target_box.kind != "medication" and payload.medication_box is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Initial physical boxes are only valid for medication items",
        )

    item = Item(
        warehouse_id=warehouse_id,
        box_id=payload.box_id,
        name=payload.name.strip(),
        description=payload.description,
        highlight_note=payload.highlight_note,
        photo_url=payload.photo_url,
        tags=payload.tags,
        aliases=payload.aliases,
    )
    _apply_llm_autogen_if_enabled(db, warehouse_id, item, changed_text=True)
    db.add(item)
    db.flush()
    consume_pending_private_media(db, warehouse_id=warehouse_id, photo_url=item.photo_url)
    initial_medication_box: MedicationBox | None = None
    if payload.medication_box is None:
        initial_stock_command_id, created_initial_stock = ensure_initial_stock_movement(
            db,
            warehouse_id=warehouse_id,
            item_id=item.id,
        )
    else:
        initial = payload.medication_box
        initial_medication_box = MedicationBox(
            warehouse_id=warehouse_id,
            item_id=item.id,
            expiry_month=initial.expiry_month,
            expiry_year=initial.expiry_year,
            content_level=initial.content_level,
            create_command_id=initial.command_id,
            created_by=current_user.id,
        )
        db.add(initial_medication_box)
        db.flush()
        initial_stock_command_id = initial.command_id
        created_initial_stock = True
        db.add(
            StockMovement(
                warehouse_id=warehouse_id,
                item_id=item.id,
                delta=1,
                command_id=initial_stock_command_id,
                note=f"medication-box:add:{initial_medication_box.id}",
            )
        )
    record_activity(
        db,
        warehouse_id=warehouse_id,
        actor_user_id=current_user.id,
        event_type="item.created",
        entity_type="item",
        entity_id=item.id,
        metadata={"name": item.name},
    )
    if initial_medication_box is not None:
        record_activity(
            db,
            warehouse_id=warehouse_id,
            actor_user_id=current_user.id,
            event_type="medication_box.created",
            entity_type="item",
            entity_id=item.id,
            metadata={"medication_box_id": initial_medication_box.id},
        )
        append_change_log(
            db,
            warehouse_id=warehouse_id,
            entity_type="medication_box",
            entity_id=initial_medication_box.id,
            action="create",
            entity_version=initial_medication_box.version,
            payload={
                "item_id": item.id,
                "expiry_month": initial_medication_box.expiry_month,
                "expiry_year": initial_medication_box.expiry_year,
                "content_level": initial_medication_box.content_level,
                "removed_at": None,
            },
        )
    append_change_log(
        db,
        warehouse_id=warehouse_id,
        entity_type="item",
        entity_id=item.id,
        action="create",
        entity_version=item.version,
        payload={"name": item.name, "box_id": item.box_id, "box_kind": target_box.kind, "highlight_note": item.highlight_note},
    )
    if created_initial_stock:
        append_change_log(
            db,
            warehouse_id=warehouse_id,
            entity_type="stock",
            entity_id=item.id,
            action="adjust",
            payload={
                "delta": 1,
                "command_id": initial_stock_command_id,
                **({"medication_box_id": initial_medication_box.id} if initial_medication_box else {}),
            },
        )
    db.commit()
    db.refresh(item)
    boxes_by_id = _active_boxes_map(db, warehouse_id)
    stock = _stock_map(db, [item.id]).get(item.id, 0)
    next_expiry = next_expiry_by_item(db, [item.id]).get(item.id)
    logger.info(
        "Item created warehouse_id=%s item_id=%s box_id=%s initial_stock_created=%s",
        warehouse_id,
        item.id,
        item.box_id,
        created_initial_stock,
    )
    return _serialize_item(boxes_by_id, item, stock=stock, favorite=False, next_expiry=next_expiry)


@router.post("/draft-from-photo", response_model=ItemPhotoDraftResponse)
def draft_item_from_photo(
    warehouse_id: str,
    payload: ItemPhotoDraftRequest,
    _membership=Depends(require_warehouse_membership),
    db: Session = Depends(get_db),
) -> ItemPhotoDraftResponse:
    logger.debug("Draft-from-photo requested warehouse_id=%s", warehouse_id)
    llm_setting = db.scalar(select(LLMSetting).where(LLMSetting.warehouse_id == warehouse_id))
    api_key: str | None = None
    pre_warnings: list[str] = []

    if llm_setting is None or not llm_setting.api_key_encrypted:
        pre_warnings.append("LLM no configurado para este warehouse; se usa fallback local.")
    else:
        try:
            api_key = decrypt_secret(llm_setting.api_key_encrypted)
        except Exception:  # noqa: BLE001
            pre_warnings.append("No se pudo leer la API key LLM; se usa fallback local.")

    output_language = llm_setting.language if llm_setting is not None else "es"

    try:
        draft = generate_item_draft_from_photo(
            payload.image_data_url,
            api_key=api_key,
            output_language=output_language,
            model_priority=normalize_model_priority(llm_setting.model_priority) if llm_setting else None,
        )
    except ValueError as exc:
        logger.error("Draft-from-photo rejected warehouse_id=%s reason=%s", warehouse_id, exc)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc

    raw_warnings = draft.get("warnings")
    model_warnings = raw_warnings if isinstance(raw_warnings, list) else []
    warnings = [*pre_warnings, *[str(w) for w in model_warnings if str(w).strip()]]
    logger.info(
        "Draft-from-photo completed warehouse_id=%s llm_used=%s warnings=%s",
        warehouse_id,
        bool(draft.get("llm_used")),
        len(warnings[:5]),
    )
    return ItemPhotoDraftResponse(
        name=str(draft.get("name") or "Articulo sin identificar")[:160],
        description=(str(draft.get("description"))[:1000] if draft.get("description") else None),
        tags=[str(tag) for tag in (draft.get("tags") or [])][:10],
        aliases=[str(alias) for alias in (draft.get("aliases") or [])][:5],
        confidence=float(draft.get("confidence") or 0.0),
        warnings=warnings[:5],
        llm_used=bool(draft.get("llm_used")),
    )


@router.get("/{item_id}", response_model=ItemResponse)
def get_item(
    warehouse_id: str,
    item_id: str,
    _membership=Depends(require_warehouse_membership),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ItemResponse:
    item = _get_item(db, warehouse_id, item_id)
    stock = _stock_map(db, [item.id]).get(item.id, 0)
    next_expiry = next_expiry_by_item(db, [item.id]).get(item.id)
    favorite = item.id in _favorite_set(db, current_user.id, [item.id])
    boxes_by_id = _active_boxes_map(db, warehouse_id)
    logger.debug(
        "Item details requested warehouse_id=%s item_id=%s user_id=%s",
        warehouse_id,
        item_id,
        current_user.id,
    )
    return _serialize_item(boxes_by_id, item, stock=stock, favorite=favorite, next_expiry=next_expiry)


# Field names recorded in `item.updated`; values are never copied into the activity.
def _record_item_update_activity(
    db: Session,
    *,
    warehouse_id: str,
    actor_user_id: str,
    item: Item,
    previous: dict,
) -> None:
    """Adds `item.updated` for changed content fields in the caller's transaction."""
    current = {
        "name": item.name,
        "description": item.description,
        "highlight_note": item.highlight_note,
        "photo_url": item.photo_url,
        "tags": list(item.tags or []),
        "aliases": list(item.aliases or []),
    }
    fields = [
        field
        for field in ("name", "description", "highlight_note", "photo_url", "tags", "aliases")
        if current[field] != previous[field]
    ]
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


@router.patch("/{item_id}", response_model=ItemResponse)
def update_item(
    warehouse_id: str,
    item_id: str,
    payload: ItemUpdateRequest,
    _membership=Depends(require_warehouse_membership),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ItemResponse:
    assert_transfer_write_allowed(
        db,
        warehouse_id=warehouse_id,
        item_ids=[item_id],
        box_ids=[payload.box_id] if payload.box_id else [],
    )
    logger.debug(
        "Update item requested warehouse_id=%s item_id=%s user_id=%s fields=%s",
        warehouse_id,
        item_id,
        current_user.id,
        sorted(payload.model_fields_set),
    )
    item = _get_item(db, warehouse_id, item_id, for_update=True)
    previous = {
        "box_id": item.box_id,
        "name": item.name,
        "description": item.description,
        "highlight_note": item.highlight_note,
        "photo_url": item.photo_url,
        "tags": list(item.tags or []),
        "aliases": list(item.aliases or []),
    }

    changed = False
    changed_text = False
    target_box: Box | None = None
    movement_target: Box | None = None
    if payload.box_id is not None:
        target_box = _get_active_box(db, warehouse_id, payload.box_id)
        if target_box.id != item.box_id:
            movement_target = target_box
        changed = True
    if payload.name is not None:
        item.name = payload.name.strip()
        changed = True
        changed_text = True
    if payload.description is not None:
        item.description = payload.description
        changed = True
        changed_text = True
    if "highlight_note" in payload.model_fields_set:
        item.highlight_note = payload.highlight_note
        changed = True
    if payload.photo_url is not None:
        item.photo_url = payload.photo_url
        consume_pending_private_media(db, warehouse_id=warehouse_id, photo_url=item.photo_url)
        changed = True
    if payload.tags is not None:
        item.tags = payload.tags
        changed = True
    if payload.aliases is not None:
        item.aliases = payload.aliases
        changed = True

    if changed:
        _apply_llm_autogen_if_enabled(db, warehouse_id, item, changed_text=changed_text)
        if movement_target is not None:
            move_item(
                db,
                warehouse_id=warehouse_id,
                actor_user_id=current_user.id,
                item=item,
                target_box=movement_target,
                previous=previous,
            )
        else:
            _record_item_update_activity(
                db,
                warehouse_id=warehouse_id,
                actor_user_id=current_user.id,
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
                payload={
                    "box_id": item.box_id,
                    "name": item.name,
                    "description": item.description,
                    "highlight_note": item.highlight_note,
                    "photo_url": item.photo_url,
                    "tags": item.tags or [],
                    "aliases": item.aliases or [],
                },
            )
        db.commit()
        db.refresh(item)
        logger.info("Item updated warehouse_id=%s item_id=%s", warehouse_id, item.id)
    else:
        logger.debug("Item update no-op warehouse_id=%s item_id=%s", warehouse_id, item.id)

    stock = _stock_map(db, [item.id]).get(item.id, 0)
    next_expiry = next_expiry_by_item(db, [item.id]).get(item.id)
    favorite = item.id in _favorite_set(db, current_user.id, [item.id])
    boxes_by_id = _active_boxes_map(db, warehouse_id)
    return _serialize_item(boxes_by_id, item, stock=stock, favorite=favorite, next_expiry=next_expiry)


@router.delete("/{item_id}", response_model=MessageResponse)
def delete_item(
    warehouse_id: str,
    item_id: str,
    _membership=Depends(require_warehouse_membership),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    assert_transfer_write_allowed(db, warehouse_id=warehouse_id, item_ids=[item_id])
    item = _get_item(db, warehouse_id, item_id, for_update=True)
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
    record_activity(
        db,
        warehouse_id=warehouse_id,
        actor_user_id=current_user.id,
        event_type="item.deleted",
        entity_type="item",
        entity_id=item.id,
        metadata={"name": item.name},
    )
    db.commit()
    logger.info("Item deleted warehouse_id=%s item_id=%s by_user=%s", warehouse_id, item.id, current_user.id)
    return MessageResponse(message="Item moved to trash")


@router.delete("/{item_id}/purge", response_model=MessageResponse)
def purge_item(
    warehouse_id: str,
    item_id: str,
    request: Request,
    _membership=Depends(require_warehouse_administrator),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    lock_item_tombstone_key(db, warehouse_id, item_id)
    assert_transfer_write_allowed(db, warehouse_id=warehouse_id, item_ids=[item_id])
    item = _get_item(db, warehouse_id, item_id, include_deleted=True, for_update=True)
    if item.deleted_at is None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only trashed items can be permanently deleted",
        )

    quarantined_photo = quarantine_item_photo(
        db,
        warehouse_id=warehouse_id,
        item_id=item_id,
        photo_url=item.photo_url,
        request_base_url=str(request.base_url) if item.photo_url else "",
    )
    try:
        if db.get(ItemTombstone, (warehouse_id, item_id)) is None:
            db.add(ItemTombstone(warehouse_id=warehouse_id, item_id=item_id))
        db.execute(delete(ItemFavorite).where(ItemFavorite.item_id == item_id))
        db.execute(
            delete(StockMovement).where(
                StockMovement.warehouse_id == warehouse_id,
                StockMovement.item_id == item_id,
            )
        )
        db.execute(
            delete(StockSetCommand).where(
                StockSetCommand.warehouse_id == warehouse_id,
                StockSetCommand.item_id == item_id,
            )
        )
        db.execute(
            update(IntakeDraft)
            .where(IntakeDraft.warehouse_id == warehouse_id, IntakeDraft.created_item_id == item_id)
            .values(created_item_id=None)
        )
        db.execute(
            update(SyncConflict)
            .where(
                SyncConflict.warehouse_id == warehouse_id,
                SyncConflict.entity_type == "item",
                SyncConflict.entity_id == item_id,
                SyncConflict.status == "open",
            )
            .values(status="resolved", resolved_at=utcnow(), resolved_by=current_user.id)
        )
        append_change_log(
            db,
            warehouse_id=warehouse_id,
            entity_type="item",
            entity_id=item_id,
            action="purge",
            entity_version=item.version + 1,
            payload={"name": item.name},
        )
        record_activity(
            db,
            warehouse_id=warehouse_id,
            actor_user_id=current_user.id,
            event_type="item.purged",
            entity_type="item",
            entity_id=item_id,
            metadata={"name": item.name},
        )
        db.delete(item)
        db.commit()
    except BaseException:
        db.rollback()
        if quarantined_photo is not None:
            restore_quarantined_photo(quarantined_photo)
        raise
    if quarantined_photo is not None:
        discard_quarantined_photo(quarantined_photo)
    logger.info("Item purged warehouse_id=%s item_id=%s by_user=%s", warehouse_id, item_id, current_user.id)
    return MessageResponse(message="Item permanently deleted")


@router.post("/{item_id}/restore", response_model=ItemResponse)
def restore_item(
    warehouse_id: str,
    item_id: str,
    _membership=Depends(require_warehouse_membership),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ItemResponse:
    assert_transfer_write_allowed(db, warehouse_id=warehouse_id, item_ids=[item_id])
    item = _get_item(db, warehouse_id, item_id, include_deleted=True, for_update=True)
    _get_active_box(db, warehouse_id, item.box_id)

    if item.deleted_at is not None:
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
        record_activity(
            db,
            warehouse_id=warehouse_id,
            actor_user_id=current_user.id,
            event_type="item.restored",
            entity_type="item",
            entity_id=item.id,
            metadata={"name": item.name},
        )
        db.commit()
        db.refresh(item)
        logger.info("Item restored warehouse_id=%s item_id=%s by_user=%s", warehouse_id, item.id, current_user.id)
    else:
        logger.debug("Item restore no-op warehouse_id=%s item_id=%s", warehouse_id, item.id)

    stock = _stock_map(db, [item.id]).get(item.id, 0)
    next_expiry = next_expiry_by_item(db, [item.id]).get(item.id)
    favorite = item.id in _favorite_set(db, current_user.id, [item.id])
    boxes_by_id = _active_boxes_map(db, warehouse_id)
    return _serialize_item(boxes_by_id, item, stock=stock, favorite=favorite, next_expiry=next_expiry)


@router.post("/{item_id}/favorite", response_model=ItemResponse)
def set_favorite(
    warehouse_id: str,
    item_id: str,
    payload: ItemFavoriteRequest,
    _membership=Depends(require_warehouse_membership),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ItemResponse:
    assert_transfer_write_allowed(db, warehouse_id=warehouse_id, item_ids=[item_id])
    item = _get_item(db, warehouse_id, item_id)
    existing = db.scalar(
        select(ItemFavorite).where(ItemFavorite.user_id == current_user.id, ItemFavorite.item_id == item_id)
    )

    if payload.is_favorite and existing is None:
        db.add(ItemFavorite(user_id=current_user.id, item_id=item_id))
    if not payload.is_favorite and existing is not None:
        db.delete(existing)
    append_change_log(
        db,
        warehouse_id=warehouse_id,
        entity_type="favorite",
        entity_id=item.id,
        action="set",
        payload={"user_id": current_user.id, "is_favorite": payload.is_favorite},
    )
    db.commit()
    logger.info(
        "Favorite flag set warehouse_id=%s item_id=%s user_id=%s value=%s",
        warehouse_id,
        item.id,
        current_user.id,
        payload.is_favorite,
    )

    stock = _stock_map(db, [item.id]).get(item.id, 0)
    next_expiry = next_expiry_by_item(db, [item.id]).get(item.id)
    boxes_by_id = _active_boxes_map(db, warehouse_id)
    return _serialize_item(
        boxes_by_id, item, stock=stock, favorite=payload.is_favorite, next_expiry=next_expiry
    )


@router.post("/{item_id}/stock/set", response_model=ItemResponse)
def set_stock(
    warehouse_id: str,
    item_id: str,
    payload: StockSetRequest,
    _membership=Depends(require_warehouse_membership),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ItemResponse:
    assert_transfer_write_allowed(db, warehouse_id=warehouse_id, item_ids=[item_id])
    # Locking the item row makes the expected-stock check and command insert one
    # operation across concurrent requests. No-op commands persist without a movement.
    item = _get_item(db, warehouse_id, item_id, for_update=True)
    item_box = _get_active_box(db, warehouse_id, item.box_id)
    if item_box.kind == "medication":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Medication stock must be changed with physical box operations",
        )

    existing = db.scalar(
        select(StockSetCommand).where(
            StockSetCommand.item_id == item_id,
            StockSetCommand.command_id == payload.command_id,
        )
    )
    current_stock = _stock_map(db, [item.id]).get(item.id, 0)
    if existing is not None and existing.target_stock != payload.target_stock:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={"message": "Command ID was already used for a different stock target", "current_stock": current_stock},
        )
    if existing is None:
        prior_movement = db.scalar(
            select(StockMovement.id).where(
                StockMovement.item_id == item_id,
                StockMovement.command_id == payload.command_id,
            )
        )
        if prior_movement is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={"message": "Command ID was already used for a stock adjustment", "current_stock": current_stock},
            )
        if current_stock != payload.expected_stock:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail={
                    "message": "Stock changed since editing began",
                    "current_stock": current_stock,
                },
            )
        delta = payload.target_stock - current_stock
        db.add(
            StockSetCommand(
                warehouse_id=warehouse_id,
                item_id=item.id,
                command_id=payload.command_id,
                expected_stock=payload.expected_stock,
                target_stock=payload.target_stock,
            )
        )
        try:
            if delta:
                db.add(
                    StockMovement(
                        warehouse_id=warehouse_id,
                        item_id=item.id,
                        delta=delta,
                        command_id=payload.command_id,
                    )
                )
                append_change_log(
                    db,
                    warehouse_id=warehouse_id,
                    entity_type="stock",
                    entity_id=item.id,
                    action="set",
                    payload={
                        "target_stock": payload.target_stock,
                        "expected_stock": payload.expected_stock,
                        "command_id": payload.command_id,
                        "delta": delta,
                    },
                )
                record_activity(
                    db,
                    warehouse_id=warehouse_id,
                    actor_user_id=current_user.id,
                    event_type="stock.adjusted",
                    entity_type="item",
                    entity_id=item.id,
                    metadata={
                        "delta": delta,
                        "stock_after": payload.target_stock,
                        "name": item.name,
                    },
                )
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            if not _is_duplicate_stock_set_command_error(exc):
                raise
            duplicate = db.scalar(
                select(StockSetCommand).where(
                    StockSetCommand.item_id == item_id,
                    StockSetCommand.command_id == payload.command_id,
                )
            )
            if duplicate is None or duplicate.target_stock != payload.target_stock:
                raise
    stock = _stock_map(db, [item.id]).get(item.id, 0)
    favorite = item.id in _favorite_set(db, current_user.id, [item.id])
    boxes_by_id = _active_boxes_map(db, warehouse_id)
    next_expiry = next_expiry_by_item(db, [item.id]).get(item.id)
    return _serialize_item(boxes_by_id, item, stock, favorite, next_expiry)


@router.post("/{item_id}/stock/adjust", response_model=ItemResponse)
def adjust_stock(
    warehouse_id: str,
    item_id: str,
    payload: StockAdjustRequest,
    _membership=Depends(require_warehouse_membership),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ItemResponse:
    logger.debug(
        "Stock adjust requested warehouse_id=%s item_id=%s user_id=%s delta=%s command_id=%s",
        warehouse_id,
        item_id,
        current_user.id,
        payload.delta,
        payload.command_id,
    )
    if payload.delta not in (-1, 1):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="delta must be +1 or -1")

    assert_transfer_write_allowed(db, warehouse_id=warehouse_id, item_ids=[item_id])
    item = _get_item(db, warehouse_id, item_id)
    item_box = _get_active_box(db, warehouse_id, item.box_id)
    if item_box.kind == "medication":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Medication stock must be changed with physical box operations",
        )

    prior_set = db.scalar(
        select(StockSetCommand.id).where(
            StockSetCommand.item_id == item_id,
            StockSetCommand.command_id == payload.command_id,
        )
    )
    if prior_set is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Command ID was already used for an absolute stock set",
        )

    existing = db.scalar(
        select(StockMovement).where(
            StockMovement.item_id == item_id,
            StockMovement.command_id == payload.command_id,
        )
    )
    if existing is None:
        db.add(
            StockMovement(
                warehouse_id=warehouse_id,
                item_id=item_id,
                delta=payload.delta,
                command_id=payload.command_id,
                note=payload.note,
            )
        )
        try:
            append_change_log(
                db,
                warehouse_id=warehouse_id,
                entity_type="stock",
                entity_id=item.id,
                action="adjust",
                payload={"delta": payload.delta, "command_id": payload.command_id},
            )
            db.flush()
            stock_after = _stock_map(db, [item.id]).get(item.id, 0)
            record_activity(
                db,
                warehouse_id=warehouse_id,
                actor_user_id=current_user.id,
                event_type="stock.adjusted",
                entity_type="item",
                entity_id=item.id,
                metadata={"delta": payload.delta, "stock_after": stock_after, "name": item.name},
            )
            db.commit()
        except IntegrityError as exc:
            db.rollback()
            if not _is_duplicate_stock_command_error(exc):
                raise
            # A concurrent request may have committed the same command while we
            # were inserting. Only that specific collision is an idempotent retry.
            duplicate = db.scalar(
                select(StockMovement.id).where(
                    StockMovement.item_id == item_id,
                    StockMovement.command_id == payload.command_id,
                )
            )
            if duplicate is None:
                raise
        except Exception:
            db.rollback()
            raise
        else:
            logger.info(
                "Stock adjusted warehouse_id=%s item_id=%s user_id=%s delta=%s command_id=%s",
                warehouse_id,
                item.id,
                current_user.id,
                payload.delta,
                payload.command_id,
            )
    else:
        logger.debug(
            "Stock adjust skipped as duplicate warehouse_id=%s item_id=%s command_id=%s",
            warehouse_id,
            item.id,
            payload.command_id,
        )

    stock = _stock_map(db, [item.id]).get(item.id, 0)
    next_expiry = next_expiry_by_item(db, [item.id]).get(item.id)
    favorite = item.id in _favorite_set(db, current_user.id, [item.id])
    boxes_by_id = _active_boxes_map(db, warehouse_id)
    return _serialize_item(boxes_by_id, item, stock=stock, favorite=favorite, next_expiry=next_expiry)


@router.post("/batch", response_model=MessageResponse)
def batch_action(
    warehouse_id: str,
    payload: ItemBatchRequest,
    _membership=Depends(require_warehouse_membership),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    logger.debug(
        "Batch action requested warehouse_id=%s user_id=%s action=%s items=%s",
        warehouse_id,
        current_user.id,
        payload.action.value,
        len(payload.item_ids),
    )
    unique_ids = list(dict.fromkeys(payload.item_ids))
    assert_transfer_write_allowed(
        db,
        warehouse_id=warehouse_id,
        item_ids=unique_ids,
        box_ids=[payload.target_box_id] if payload.target_box_id else [],
    )
    items = db.scalars(
        select(Item).where(
            Item.warehouse_id == warehouse_id,
            Item.id.in_(unique_ids),
            Item.deleted_at.is_(None),
        )
    ).all()

    if len(items) != len(unique_ids):
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Some items are not available")

    batch_metadata: dict = {}
    if payload.action == ItemBatchAction.move:
        if not payload.target_box_id:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="target_box_id is required")
        target_box = _get_active_box(db, warehouse_id, payload.target_box_id)
        batch_metadata.update({"target_box_id": target_box.id, "target_box_name": target_box.name})
        for item in items:
            ensure_item_move_keeps_box_kind(
                db,
                warehouse_id=warehouse_id,
                item=item,
                target_box=target_box,
            )
        for item in items:
            item.box_id = payload.target_box_id
            item.version += 1
            append_change_log(
                db,
                warehouse_id=warehouse_id,
                entity_type="item",
                entity_id=item.id,
                action="move",
                entity_version=item.version,
                payload={"box_id": payload.target_box_id},
            )

    elif payload.action == ItemBatchAction.favorite:
        existing = set(
            db.scalars(
                select(ItemFavorite.item_id).where(
                    ItemFavorite.user_id == current_user.id,
                    ItemFavorite.item_id.in_(unique_ids),
                )
            ).all()
        )
        for item_id in unique_ids:
            if item_id not in existing:
                db.add(ItemFavorite(user_id=current_user.id, item_id=item_id))
        for item_id in unique_ids:
            append_change_log(
                db,
                warehouse_id=warehouse_id,
                entity_type="favorite",
                entity_id=item_id,
                action="set",
                payload={"user_id": current_user.id, "is_favorite": True},
            )

    elif payload.action == ItemBatchAction.unfavorite:
        db.execute(
            delete(ItemFavorite).where(
                ItemFavorite.user_id == current_user.id,
                ItemFavorite.item_id.in_(unique_ids),
            )
        )
        for item_id in unique_ids:
            append_change_log(
                db,
                warehouse_id=warehouse_id,
                entity_type="favorite",
                entity_id=item_id,
                action="set",
                payload={"user_id": current_user.id, "is_favorite": False},
            )

    elif payload.action == ItemBatchAction.delete:
        now = utcnow()
        for item in items:
            item.deleted_at = now
            item.version += 1
            append_change_log(
                db,
                warehouse_id=warehouse_id,
                entity_type="item",
                entity_id=item.id,
                action="delete",
                entity_version=item.version,
            )

    record_activity(
        db,
        warehouse_id=warehouse_id,
        actor_user_id=current_user.id,
        event_type=f"items.batch.{payload.action.value}",
        entity_type="item",
        metadata={"count": len(unique_ids), **batch_metadata},
    )
    db.commit()
    logger.info(
        "Batch action applied warehouse_id=%s user_id=%s action=%s unique_items=%s",
        warehouse_id,
        current_user.id,
        payload.action.value,
        len(unique_ids),
    )
    return MessageResponse(message=f"Batch action '{payload.action.value}' applied to {len(unique_ids)} items")
