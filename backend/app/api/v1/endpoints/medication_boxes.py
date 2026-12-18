import logging
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_warehouse_membership
from app.db.session import get_db
from app.models.box import Box
from app.models.item import Item
from app.models.medication_box import MedicationBox
from app.models.stock_movement import StockMovement
from app.models.user import User
from app.schemas.medication_box import (
    MedicationBoxActionResponse,
    MedicationBoxCreateRequest,
    MedicationBoxRemoveRequest,
    MedicationBoxResponse,
    MedicationBoxUpdateRequest,
)
from app.services.activity import record_activity
from app.services.sync_log import append_change_log

router = APIRouter(prefix="/warehouses/{warehouse_id}/items", tags=["medication boxes"])
logger = logging.getLogger(__name__)


def _get_item(
    db: Session,
    warehouse_id: str,
    item_id: str,
    *,
    for_update: bool = False,
) -> tuple[Item, Box]:
    query = select(Item).where(
        Item.id == item_id,
        Item.warehouse_id == warehouse_id,
        Item.deleted_at.is_(None),
    )
    if for_update:
        query = query.with_for_update()
    item = db.scalar(query)
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item not found")

    box = db.scalar(
        select(Box).where(
            Box.id == item.box_id,
            Box.warehouse_id == warehouse_id,
            Box.deleted_at.is_(None),
        )
    )
    if box is None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Item box is not active")
    if box.kind != "medication":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Physical medication boxes are only available for medication boxes",
        )
    return item, box


def _movement(db: Session, item_id: str, command_id: str) -> StockMovement | None:
    return db.scalar(
        select(StockMovement).where(
            StockMovement.item_id == item_id,
            StockMovement.command_id == command_id,
        )
    )


def _stock_and_available_count(db: Session, warehouse_id: str, item_id: str) -> tuple[int, int]:
    stock = int(
        db.scalar(
            select(func.coalesce(func.sum(StockMovement.delta), 0)).where(
                StockMovement.warehouse_id == warehouse_id,
                StockMovement.item_id == item_id,
            )
        )
        or 0
    )
    available = int(
        db.scalar(
            select(func.count(MedicationBox.id)).where(
                MedicationBox.warehouse_id == warehouse_id,
                MedicationBox.item_id == item_id,
                MedicationBox.removed_at.is_(None),
            )
        )
        or 0
    )
    if stock != available:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Medication stock does not match available physical boxes",
        )
    return stock, available


def _action_response(box: MedicationBox, stock: int) -> MedicationBoxActionResponse:
    return MedicationBoxActionResponse(medication_box=MedicationBoxResponse.model_validate(box), stock=stock)


def _record_box_change(
    db: Session,
    *,
    warehouse_id: str,
    actor_user_id: str,
    item: Item,
    box: MedicationBox,
    action: str,
    payload: dict,
) -> None:
    append_change_log(
        db,
        warehouse_id=warehouse_id,
        entity_type="medication_box",
        entity_id=box.id,
        action=action,
        entity_version=box.version,
        payload={"item_id": item.id, **payload},
    )
    record_activity(
        db,
        warehouse_id=warehouse_id,
        actor_user_id=actor_user_id,
        event_type=f"medication_box.{action}d" if action in ("create", "remove") else "medication_box.updated",
        entity_type="item",
        entity_id=item.id,
        metadata={"medication_box_id": box.id},
    )


@router.get("/{item_id}/medication-boxes", response_model=list[MedicationBoxResponse])
def list_medication_boxes(
    warehouse_id: str,
    item_id: str,
    _membership=Depends(require_warehouse_membership),
    db: Session = Depends(get_db),
) -> list[MedicationBoxResponse]:
    _get_item(db, warehouse_id, item_id)
    boxes = db.scalars(
        select(MedicationBox)
        .where(
            MedicationBox.warehouse_id == warehouse_id,
            MedicationBox.item_id == item_id,
            MedicationBox.removed_at.is_(None),
        )
        .order_by(
            MedicationBox.expiry_year.asc(),
            MedicationBox.expiry_month.asc(),
            MedicationBox.created_at.asc(),
            MedicationBox.id.asc(),
        )
    ).all()
    return [MedicationBoxResponse.model_validate(box) for box in boxes]


@router.post(
    "/{item_id}/medication-boxes",
    response_model=MedicationBoxActionResponse,
    status_code=status.HTTP_201_CREATED,
)
def add_medication_box(
    warehouse_id: str,
    item_id: str,
    payload: MedicationBoxCreateRequest,
    _membership=Depends(require_warehouse_membership),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MedicationBoxActionResponse:
    item, _box = _get_item(db, warehouse_id, item_id, for_update=True)

    existing_box = db.scalar(
        select(MedicationBox).where(
            MedicationBox.warehouse_id == warehouse_id,
            MedicationBox.item_id == item_id,
            MedicationBox.create_command_id == payload.command_id,
        )
    )
    if existing_box is not None:
        movement = _movement(db, item_id, payload.command_id)
        expected_note = f"medication-box:add:{existing_box.id}"
        if (
            existing_box.expiry_month != payload.expiry_month
            or existing_box.expiry_year != payload.expiry_year
            or existing_box.content_level != payload.content_level
            or movement is None
            or movement.delta != 1
            or movement.note != expected_note
        ):
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Command id was already used")
        stock, _available = _stock_and_available_count(db, warehouse_id, item_id)
        return _action_response(existing_box, stock)

    if _movement(db, item_id, payload.command_id) is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Command id was already used")

    stock, _available = _stock_and_available_count(db, warehouse_id, item_id)
    box = MedicationBox(
        warehouse_id=warehouse_id,
        item_id=item_id,
        expiry_month=payload.expiry_month,
        expiry_year=payload.expiry_year,
        content_level=payload.content_level,
        create_command_id=payload.command_id,
        created_by=current_user.id,
    )
    db.add(box)
    db.flush()
    note = f"medication-box:add:{box.id}"
    db.add(
        StockMovement(
            warehouse_id=warehouse_id,
            item_id=item_id,
            delta=1,
            command_id=payload.command_id,
            note=note,
        )
    )
    _record_box_change(
        db,
        warehouse_id=warehouse_id,
        actor_user_id=current_user.id,
        item=item,
        box=box,
        action="create",
        payload={
            "expiry_month": box.expiry_month,
            "expiry_year": box.expiry_year,
            "content_level": box.content_level,
            "removed_at": None,
        },
    )
    append_change_log(
        db,
        warehouse_id=warehouse_id,
        entity_type="stock",
        entity_id=item.id,
        action="adjust",
        payload={"delta": 1, "command_id": payload.command_id, "medication_box_id": box.id},
    )
    try:
        db.flush()
        new_stock = stock + 1
        _stock_and_available_count(db, warehouse_id, item_id)
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(box)
    logger.info(
        "Medication box added warehouse_id=%s item_id=%s box_id=%s user_id=%s",
        warehouse_id,
        item_id,
        box.id,
        current_user.id,
    )
    return _action_response(box, new_stock)


@router.patch(
    "/{item_id}/medication-boxes/{medication_box_id}",
    response_model=MedicationBoxActionResponse,
)
def update_medication_box(
    warehouse_id: str,
    item_id: str,
    medication_box_id: str,
    payload: MedicationBoxUpdateRequest,
    _membership=Depends(require_warehouse_membership),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MedicationBoxActionResponse:
    item, _box = _get_item(db, warehouse_id, item_id, for_update=True)
    medication_box = db.scalar(
        select(MedicationBox)
        .where(
            MedicationBox.id == medication_box_id,
            MedicationBox.warehouse_id == warehouse_id,
            MedicationBox.item_id == item_id,
        )
        .with_for_update()
    )
    if medication_box is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medication box not found")
    stock, _available = _stock_and_available_count(db, warehouse_id, item_id)
    if medication_box.removed_at is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Medication box was removed")

    if medication_box.content_level == payload.content_level:
        return _action_response(medication_box, stock)

    medication_box.content_level = payload.content_level
    medication_box.updated_by = current_user.id
    medication_box.version += 1
    _record_box_change(
        db,
        warehouse_id=warehouse_id,
        actor_user_id=current_user.id,
        item=item,
        box=medication_box,
        action="update",
        payload={"content_level": medication_box.content_level, "removed_at": None},
    )
    try:
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(medication_box)
    return _action_response(medication_box, stock)


@router.post(
    "/{item_id}/medication-boxes/{medication_box_id}/remove",
    response_model=MedicationBoxActionResponse,
)
def remove_medication_box(
    warehouse_id: str,
    item_id: str,
    medication_box_id: str,
    payload: MedicationBoxRemoveRequest,
    _membership=Depends(require_warehouse_membership),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MedicationBoxActionResponse:
    item, _box = _get_item(db, warehouse_id, item_id, for_update=True)
    note = f"medication-box:remove:{medication_box_id}"
    movement = _movement(db, item_id, payload.command_id)
    if movement is not None:
        medication_box = db.scalar(
            select(MedicationBox).where(
                MedicationBox.id == medication_box_id,
                MedicationBox.warehouse_id == warehouse_id,
                MedicationBox.item_id == item_id,
            )
        )
        if movement.delta != -1 or movement.note != note or medication_box is None or medication_box.removed_at is None:
            raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Command id was already used")
        stock, _available = _stock_and_available_count(db, warehouse_id, item_id)
        return _action_response(medication_box, stock)

    medication_box = db.scalar(
        select(MedicationBox)
        .where(
            MedicationBox.id == medication_box_id,
            MedicationBox.warehouse_id == warehouse_id,
            MedicationBox.item_id == item_id,
        )
        .with_for_update()
    )
    if medication_box is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Medication box not found")
    stock, _available = _stock_and_available_count(db, warehouse_id, item_id)
    if medication_box.removed_at is not None:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Medication box was removed")
    if stock < 1:
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Medication stock is empty")

    medication_box.removed_at = datetime.now(UTC)
    medication_box.removed_by = current_user.id
    medication_box.version += 1
    db.add(
        StockMovement(
            warehouse_id=warehouse_id,
            item_id=item_id,
            delta=-1,
            command_id=payload.command_id,
            note=note,
        )
    )
    _record_box_change(
        db,
        warehouse_id=warehouse_id,
        actor_user_id=current_user.id,
        item=item,
        box=medication_box,
        action="remove",
        payload={"content_level": medication_box.content_level, "removed_at": medication_box.removed_at.isoformat()},
    )
    append_change_log(
        db,
        warehouse_id=warehouse_id,
        entity_type="stock",
        entity_id=item.id,
        action="adjust",
        payload={"delta": -1, "command_id": payload.command_id, "medication_box_id": medication_box.id},
    )
    try:
        db.flush()
        new_stock = stock - 1
        _stock_and_available_count(db, warehouse_id, item_id)
        db.commit()
    except Exception:
        db.rollback()
        raise
    db.refresh(medication_box)
    logger.info(
        "Medication box removed warehouse_id=%s item_id=%s box_id=%s user_id=%s",
        warehouse_id,
        item_id,
        medication_box.id,
        current_user.id,
    )
    return _action_response(medication_box, new_stock)
