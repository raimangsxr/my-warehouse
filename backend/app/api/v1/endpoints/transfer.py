import secrets
import uuid
from collections import defaultdict
from datetime import UTC, datetime

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_warehouse_administrator
from app.db.session import get_db
from app.models.box import Box
from app.models.item import Item
from app.models.medication_box import MedicationBox
from app.models.stock_movement import StockMovement
from app.models.user import User
from app.models.warehouse import Warehouse
from app.schemas.transfer import (
    ExportBox,
    ExportItem,
    ExportMedicationBox,
    ExportStockMovement,
    ExportWarehouse,
    WarehouseExportResponse,
    WarehouseImportRequest,
    WarehouseImportResponse,
)
from app.services.box_codes import coerce_unique_short_code
from app.services.box_transfer_guard import assert_warehouse_has_no_active_transfer
from app.services.sync_log import append_change_log

router = APIRouter(prefix="/warehouses/{warehouse_id}", tags=["transfer"])


def utcnow() -> datetime:
    return datetime.now(UTC).replace(tzinfo=None)


def _get_warehouse(db: Session, warehouse_id: str) -> Warehouse:
    warehouse = db.scalar(select(Warehouse).where(Warehouse.id == warehouse_id))
    if warehouse is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Warehouse not found")
    return warehouse


def _invalid_snapshot(detail: str) -> None:
    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)


def _require_unique(values: list[str], entity: str) -> None:
    if len(values) != len(set(values)):
        _invalid_snapshot(f"Duplicate {entity} identifiers in import snapshot")


def _validate_medication_history(payload: WarehouseImportRequest, item_kinds: dict[str, str]) -> None:
    if payload.schema_version == 1:
        if any(box.kind == "medication" for box in payload.boxes):
            _invalid_snapshot("Schema version 1 cannot import medication boxes")
        if payload.medication_boxes is not None:
            _invalid_snapshot("Schema version 1 cannot contain medication box history")
        return

    if payload.stock_movements is None or payload.medication_boxes is None:
        _invalid_snapshot("Schema version 2 requires stock_movements and medication_boxes arrays")
    if any("kind" not in box.model_fields_set for box in payload.boxes):
        _invalid_snapshot("Schema version 2 requires a kind for every box")

    medication_item_ids = {item_id for item_id, kind in item_kinds.items() if kind == "medication"}
    medication_boxes_by_item: dict[str, list[ExportMedicationBox]] = defaultdict(list)
    for physical_box in payload.medication_boxes:
        if physical_box.item_id not in item_kinds:
            _invalid_snapshot(f"Medication box {physical_box.id} refers to an item outside the snapshot")
        if item_kinds[physical_box.item_id] != "medication":
            _invalid_snapshot(f"Medication box {physical_box.id} refers to an item in a normal box")
        if physical_box.removed_at is not None and physical_box.removed_at < physical_box.created_at:
            _invalid_snapshot(f"Medication box {physical_box.id} has an invalid removal date")
        if physical_box.removed_at is not None and physical_box.removed_by is None:
            _invalid_snapshot(f"Removed medication box {physical_box.id} is missing its audit actor")
        medication_boxes_by_item[physical_box.item_id].append(physical_box)

    movements_by_item: dict[str, list[ExportStockMovement]] = defaultdict(list)
    for movement in payload.stock_movements:
        if movement.item_id not in item_kinds:
            _invalid_snapshot(f"Stock movement {movement.id} refers to an item outside the snapshot")
        movements_by_item[movement.item_id].append(movement)

    for item_id in medication_item_ids:
        physical_boxes = medication_boxes_by_item.get(item_id, [])
        if not physical_boxes:
            _invalid_snapshot(f"Medication item {item_id} has no physical box history")

        item_movements = movements_by_item.get(item_id, [])
        recognized_movements: set[str] = set()
        for physical_box in physical_boxes:
            add_note = f"medication-box:add:{physical_box.id}"
            adds = [movement for movement in item_movements if movement.note == add_note]
            if len(adds) != 1 or adds[0].delta != 1 or adds[0].command_id != physical_box.create_command_id:
                _invalid_snapshot(f"Medication box {physical_box.id} has incomplete creation history")
            recognized_movements.add(adds[0].id)

            remove_note = f"medication-box:remove:{physical_box.id}"
            removals = [movement for movement in item_movements if movement.note == remove_note]
            if physical_box.removed_at is None:
                if removals:
                    _invalid_snapshot(f"Available medication box {physical_box.id} has removal history")
            else:
                if len(removals) != 1 or removals[0].delta != -1:
                    _invalid_snapshot(f"Medication box {physical_box.id} has incomplete removal history")
                recognized_movements.add(removals[0].id)

        if len(recognized_movements) != len(item_movements):
            _invalid_snapshot(f"Medication item {item_id} contains unsupported stock movements")
        available_count = sum(physical_box.removed_at is None for physical_box in physical_boxes)
        if sum(movement.delta for movement in item_movements) != available_count:
            _invalid_snapshot(f"Medication item {item_id} stock does not match available physical boxes")


def _prepare_import(
    db: Session,
    warehouse_id: str,
    payload: WarehouseImportRequest,
) -> tuple[dict[str, str], dict[str, str], dict[str, str], dict[str, str], dict[str, str]]:
    _require_unique([box.id for box in payload.boxes], "box")
    _require_unique([item.id for item in payload.items], "item")
    if payload.stock_movements is not None:
        _require_unique([movement.id for movement in payload.stock_movements], "stock movement")
        movement_commands = [(movement.item_id, movement.command_id) for movement in payload.stock_movements]
        if len(movement_commands) != len(set(movement_commands)):
            _invalid_snapshot("Duplicate stock movement commands in import snapshot")
    if payload.medication_boxes is not None:
        _require_unique([box.id for box in payload.medication_boxes], "medication box")
        medication_commands = [(box.item_id, box.create_command_id) for box in payload.medication_boxes]
        if len(medication_commands) != len(set(medication_commands)):
            _invalid_snapshot("Duplicate medication box creation commands in import snapshot")

    box_id_map: dict[str, str] = {}
    for box_payload in payload.boxes:
        existing = db.get(Box, box_payload.id)
        box_id_map[box_payload.id] = (
            box_payload.id
            if existing is None or existing.warehouse_id == warehouse_id
            else str(uuid.uuid4())
        )

    target_boxes = db.scalars(select(Box).where(Box.warehouse_id == warehouse_id)).all()
    effective_kinds = {box.id: box.kind for box in target_boxes}
    parent_by_box = {box.id: box.parent_box_id for box in target_boxes}
    payload_box_ids = set(box_id_map)
    mapped_parent_by_source: dict[str, str | None] = {}

    for box_payload in payload.boxes:
        mapped_id = box_id_map[box_payload.id]
        existing_box = db.scalar(
            select(Box).where(Box.id == mapped_id, Box.warehouse_id == warehouse_id)
        )
        if existing_box is not None and existing_box.kind != box_payload.kind:
            _invalid_snapshot(f"Box {box_payload.id} cannot change kind during import")
        if box_payload.is_inbound and box_payload.kind != "normal":
            _invalid_snapshot("The inbound box must be normal")

        if box_payload.parent_box_id is None:
            mapped_parent_id = None
        elif box_payload.parent_box_id in payload_box_ids:
            mapped_parent_id = box_id_map[box_payload.parent_box_id]
        else:
            target_parent = db.scalar(
                select(Box).where(
                    Box.id == box_payload.parent_box_id,
                    Box.warehouse_id == warehouse_id,
                )
            )
            if target_parent is None:
                _invalid_snapshot(
                    f"Parent box {box_payload.parent_box_id} not found for box {box_payload.id}"
                )
            mapped_parent_id = target_parent.id

        mapped_parent_by_source[box_payload.id] = mapped_parent_id
        effective_kinds[mapped_id] = box_payload.kind
        parent_by_box[mapped_id] = mapped_parent_id

    for box_payload in payload.boxes:
        mapped_id = box_id_map[box_payload.id]
        parent_id = mapped_parent_by_source[box_payload.id]
        if parent_id is not None:
            parent_kind = effective_kinds.get(parent_id)
            if parent_kind is None:
                _invalid_snapshot(f"Parent box {box_payload.parent_box_id} is outside the target warehouse")
            if parent_kind == "medication" and box_payload.kind != "medication":
                _invalid_snapshot("A medication box cannot contain a normal box")

    for start_id in parent_by_box:
        seen: set[str] = set()
        current_id: str | None = start_id
        while current_id is not None and current_id in parent_by_box:
            if current_id in seen:
                _invalid_snapshot("Cyclic box parent references in import snapshot")
            seen.add(current_id)
            current_id = parent_by_box[current_id]

    item_id_map: dict[str, str] = {}
    for item_payload in payload.items:
        existing = db.get(Item, item_payload.id)
        item_id_map[item_payload.id] = (
            item_payload.id
            if existing is None or existing.warehouse_id == warehouse_id
            else str(uuid.uuid4())
        )

    item_kinds: dict[str, str] = {}
    for item_payload in payload.items:
        mapped_box_id = box_id_map.get(item_payload.box_id, item_payload.box_id)
        box_kind = effective_kinds.get(mapped_box_id)
        if box_kind is None:
            _invalid_snapshot(f"Box {item_payload.box_id} not found for item {item_payload.id}")
        item_kinds[item_payload.id] = box_kind

        mapped_item_id = item_id_map[item_payload.id]
        existing_item = db.scalar(
            select(Item).where(Item.id == mapped_item_id, Item.warehouse_id == warehouse_id)
        )
        if existing_item is not None:
            existing_box_kind = effective_kinds.get(existing_item.box_id)
            if existing_box_kind is None:
                _invalid_snapshot(f"Existing item {existing_item.id} has no box in the target warehouse")
            if existing_box_kind != box_kind:
                _invalid_snapshot(f"Item {item_payload.id} cannot move between box kinds during import")

    _validate_medication_history(payload, item_kinds)

    medication_box_id_map: dict[str, str] = {}
    if payload.medication_boxes is not None:
        for physical_box in payload.medication_boxes:
            mapped_item_id = item_id_map.get(physical_box.item_id)
            if mapped_item_id is None:
                _invalid_snapshot(f"Medication box {physical_box.id} refers to an unknown item")
            existing_command = db.scalar(
                select(MedicationBox).where(
                    MedicationBox.warehouse_id == warehouse_id,
                    MedicationBox.item_id == mapped_item_id,
                    MedicationBox.create_command_id == physical_box.create_command_id,
                )
            )
            existing_by_id = db.get(MedicationBox, physical_box.id)
            if existing_command is not None:
                mapped_id = existing_command.id
            elif existing_by_id is None or (
                existing_by_id.warehouse_id == warehouse_id and existing_by_id.item_id == mapped_item_id
            ):
                mapped_id = physical_box.id
            else:
                mapped_id = str(uuid.uuid4())
            medication_box_id_map[physical_box.id] = mapped_id

    movement_item_ids: set[str] = set()
    for movement in payload.stock_movements or []:
        mapped_item_id = item_id_map.get(movement.item_id)
        if mapped_item_id is None:
            existing_item = db.scalar(
                select(Item).where(Item.id == movement.item_id, Item.warehouse_id == warehouse_id)
            )
            if existing_item is None:
                _invalid_snapshot(f"Item {movement.item_id} not found for stock movement {movement.id}")
            mapped_item_id = existing_item.id
        movement_item_ids.add(movement.item_id)
        if payload.schema_version == 1:
            existing_item = db.get(Item, mapped_item_id)
            if existing_item is not None:
                existing_kind = effective_kinds.get(existing_item.box_id)
                if existing_kind == "medication":
                    _invalid_snapshot("Schema version 1 cannot import stock movements for medication items")

    if payload.schema_version == 1 and any(kind == "medication" for kind in item_kinds.values()):
        _invalid_snapshot("Schema version 1 cannot import items into medication boxes")

    return box_id_map, item_id_map, medication_box_id_map, item_kinds, mapped_parent_by_source


@router.get("/export", response_model=WarehouseExportResponse)
def export_warehouse(
    warehouse_id: str,
    _membership=Depends(require_warehouse_administrator),
    _current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WarehouseExportResponse:
    warehouse = _get_warehouse(db, warehouse_id)

    boxes = db.scalars(select(Box).where(Box.warehouse_id == warehouse_id).order_by(Box.created_at.asc())).all()
    items = db.scalars(select(Item).where(Item.warehouse_id == warehouse_id).order_by(Item.created_at.asc())).all()
    stock_movements = db.scalars(
        select(StockMovement).where(StockMovement.warehouse_id == warehouse_id).order_by(StockMovement.created_at.asc())
    ).all()
    medication_boxes = db.scalars(
        select(MedicationBox)
        .where(MedicationBox.warehouse_id == warehouse_id)
        .order_by(MedicationBox.created_at.asc(), MedicationBox.id.asc())
    ).all()

    return WarehouseExportResponse(
        exported_at=utcnow(),
        warehouse=ExportWarehouse(id=warehouse.id, name=warehouse.name),
        boxes=[
            ExportBox(
                id=box.id,
                parent_box_id=box.parent_box_id,
                name=box.name,
                description=box.description,
                physical_location=box.physical_location,
                short_code=box.short_code,
                qr_token=box.qr_token,
                is_inbound=box.is_inbound,
                kind=box.kind,
                version=box.version,
                deleted_at=box.deleted_at,
            )
            for box in boxes
        ],
        items=[
            ExportItem(
                id=item.id,
                box_id=item.box_id,
                name=item.name,
                description=item.description,
                highlight_note=item.highlight_note,
                photo_url=item.photo_url,
                tags=item.tags or [],
                aliases=item.aliases or [],
                version=item.version,
                deleted_at=item.deleted_at,
            )
            for item in items
        ],
        stock_movements=[
            ExportStockMovement(
                id=movement.id,
                item_id=movement.item_id,
                delta=movement.delta,
                command_id=movement.command_id,
                note=movement.note,
                created_at=movement.created_at,
            )
            for movement in stock_movements
        ],
        medication_boxes=[
            ExportMedicationBox(
                id=box.id,
                item_id=box.item_id,
                expiry_month=box.expiry_month,
                expiry_year=box.expiry_year,
                content_level=box.content_level,
                create_command_id=box.create_command_id,
                version=box.version,
                created_by=box.created_by,
                updated_by=box.updated_by,
                removed_by=box.removed_by,
                created_at=box.created_at,
                updated_at=box.updated_at,
                removed_at=box.removed_at,
            )
            for box in medication_boxes
        ],
    )


@router.post("/import", response_model=WarehouseImportResponse)
def import_warehouse(
    warehouse_id: str,
    payload: WarehouseImportRequest,
    _membership=Depends(require_warehouse_administrator),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WarehouseImportResponse:
    assert_warehouse_has_no_active_transfer(db, warehouse_id)
    warehouse = _get_warehouse(db, warehouse_id)
    box_id_map, item_id_map, medication_box_id_map, _item_kinds, mapped_parent_by_source = _prepare_import(
        db, warehouse_id, payload
    )

    warehouse.name = payload.warehouse.name.strip() or warehouse.name

    pending_boxes = {box.id: box for box in payload.boxes}
    boxes_upserted = 0
    while pending_boxes:
        progressed = False
        for box_id, box_payload in list(pending_boxes.items()):
            if box_payload.parent_box_id in pending_boxes:
                continue

            mapped_box_id = box_id_map[box_payload.id]
            mapped_parent_id = mapped_parent_by_source[box_payload.id]
            is_inbound = bool(box_payload.is_inbound)
            if is_inbound:
                existing_inbound_id = db.scalar(
                    select(Box.id).where(
                        Box.warehouse_id == warehouse_id,
                        Box.is_inbound.is_(True),
                        Box.deleted_at.is_(None),
                        Box.id != mapped_box_id,
                    )
                )
                if existing_inbound_id is not None:
                    is_inbound = False

            existing_box = db.scalar(select(Box).where(Box.id == mapped_box_id, Box.warehouse_id == warehouse_id))
            if existing_box is None:
                qr_token = box_payload.qr_token
                qr_owner = db.scalar(select(Box.id).where(Box.qr_token == qr_token))
                if qr_owner is not None and qr_owner != mapped_box_id:
                    qr_token = secrets.token_urlsafe(24)
                short_code = coerce_unique_short_code(
                    db,
                    box_payload.short_code,
                    exclude_box_id=mapped_box_id,
                )
                db.add(
                    Box(
                        id=mapped_box_id,
                        warehouse_id=warehouse_id,
                        parent_box_id=mapped_parent_id,
                        name=box_payload.name,
                        description=box_payload.description,
                        physical_location=box_payload.physical_location,
                        short_code=short_code,
                        qr_token=qr_token,
                        is_inbound=is_inbound,
                        kind=box_payload.kind,
                        version=box_payload.version,
                        deleted_at=box_payload.deleted_at,
                    )
                )
                db.flush()
            else:
                qr_token = box_payload.qr_token
                qr_owner = db.scalar(select(Box.id).where(Box.qr_token == qr_token, Box.id != existing_box.id))
                if qr_owner is not None:
                    qr_token = existing_box.qr_token
                existing_box.parent_box_id = mapped_parent_id
                existing_box.name = box_payload.name
                existing_box.description = box_payload.description
                existing_box.physical_location = box_payload.physical_location
                existing_box.short_code = coerce_unique_short_code(
                    db,
                    box_payload.short_code,
                    exclude_box_id=existing_box.id,
                )
                existing_box.qr_token = qr_token
                existing_box.is_inbound = is_inbound
                existing_box.kind = box_payload.kind
                existing_box.version = box_payload.version
                existing_box.deleted_at = box_payload.deleted_at

            append_change_log(
                db,
                warehouse_id=warehouse_id,
                entity_type="box",
                entity_id=mapped_box_id,
                action="import",
                entity_version=box_payload.version,
                payload={"name": box_payload.name, "is_inbound": is_inbound, "kind": box_payload.kind},
            )
            boxes_upserted += 1
            pending_boxes.pop(box_id)
            progressed = True

        if not progressed:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Cyclic or invalid box parent references",
            )

    item_box_ids = set(db.scalars(select(Box.id).where(Box.warehouse_id == warehouse_id)).all())
    items_upserted = 0
    for item_payload in payload.items:
        mapped_item_id = item_id_map[item_payload.id]
        mapped_box_id = box_id_map.get(item_payload.box_id, item_payload.box_id)
        if mapped_box_id not in item_box_ids:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail=f"Box {item_payload.box_id} not found for item {item_payload.id}",
            )

        existing_item = db.scalar(select(Item).where(Item.id == mapped_item_id, Item.warehouse_id == warehouse_id))
        if existing_item is None:
            db.add(
                Item(
                    id=mapped_item_id,
                    warehouse_id=warehouse_id,
                    box_id=mapped_box_id,
                    name=item_payload.name,
                    description=item_payload.description,
                    highlight_note=item_payload.highlight_note,
                    photo_url=item_payload.photo_url,
                    tags=item_payload.tags,
                    aliases=item_payload.aliases,
                    version=item_payload.version,
                    deleted_at=item_payload.deleted_at,
                )
            )
        else:
            existing_item.box_id = mapped_box_id
            existing_item.name = item_payload.name
            existing_item.description = item_payload.description
            existing_item.highlight_note = item_payload.highlight_note
            existing_item.photo_url = item_payload.photo_url
            existing_item.tags = item_payload.tags
            existing_item.aliases = item_payload.aliases
            existing_item.version = item_payload.version
            existing_item.deleted_at = item_payload.deleted_at

        append_change_log(
            db,
            warehouse_id=warehouse_id,
            entity_type="item",
            entity_id=mapped_item_id,
            action="import",
            entity_version=item_payload.version,
            payload={
                "name": item_payload.name,
                "box_id": mapped_box_id,
                "highlight_note": item_payload.highlight_note,
            },
        )
        items_upserted += 1

    db.flush()
    medication_boxes_upserted = 0
    for box_payload in payload.medication_boxes or []:
        mapped_box_id = medication_box_id_map[box_payload.id]
        mapped_item_id = item_id_map[box_payload.item_id]
        existing_box = db.scalar(
            select(MedicationBox).where(
                MedicationBox.id == mapped_box_id,
                MedicationBox.warehouse_id == warehouse_id,
            )
        )
        if existing_box is None:
            db.add(
                MedicationBox(
                    id=mapped_box_id,
                    warehouse_id=warehouse_id,
                    item_id=mapped_item_id,
                    expiry_month=box_payload.expiry_month,
                    expiry_year=box_payload.expiry_year,
                    content_level=box_payload.content_level,
                    create_command_id=box_payload.create_command_id,
                    version=box_payload.version,
                    created_by=(
                        box_payload.created_by
                        if db.get(User, box_payload.created_by) is not None
                        else current_user.id
                    ),
                    updated_by=(
                        box_payload.updated_by
                        if box_payload.updated_by is not None
                        and db.get(User, box_payload.updated_by) is not None
                        else None
                    ),
                    removed_by=(
                        box_payload.removed_by
                        if box_payload.removed_by is not None
                        and db.get(User, box_payload.removed_by) is not None
                        else current_user.id if box_payload.removed_at is not None else None
                    ),
                    created_at=box_payload.created_at,
                    updated_at=box_payload.updated_at,
                    removed_at=box_payload.removed_at,
                )
            )
        else:
            if existing_box.item_id != mapped_item_id:
                _invalid_snapshot(f"Medication box {box_payload.id} cannot move between items during import")
            existing_box.created_by = (
                box_payload.created_by
                if db.get(User, box_payload.created_by) is not None
                else current_user.id
            )
            existing_box.expiry_month = box_payload.expiry_month
            existing_box.expiry_year = box_payload.expiry_year
            existing_box.content_level = box_payload.content_level
            existing_box.version = box_payload.version
            existing_box.updated_by = (
                box_payload.updated_by
                if box_payload.updated_by is not None and db.get(User, box_payload.updated_by) is not None
                else None
            )
            existing_box.removed_by = (
                box_payload.removed_by
                if box_payload.removed_by is not None and db.get(User, box_payload.removed_by) is not None
                else current_user.id if box_payload.removed_at is not None else None
            )
            existing_box.created_at = box_payload.created_at
            existing_box.updated_at = box_payload.updated_at
            existing_box.removed_at = box_payload.removed_at

        append_change_log(
            db,
            warehouse_id=warehouse_id,
            entity_type="medication_box",
            entity_id=mapped_box_id,
            action="import",
            entity_version=box_payload.version,
            payload={
                "item_id": mapped_item_id,
                "expiry_month": box_payload.expiry_month,
                "expiry_year": box_payload.expiry_year,
                "content_level": box_payload.content_level,
                "removed_at": box_payload.removed_at.isoformat() if box_payload.removed_at else None,
            },
        )
        medication_boxes_upserted += 1

    stock_movements_upserted = 0
    for movement_payload in payload.stock_movements or []:
        mapped_item_id = item_id_map.get(movement_payload.item_id, movement_payload.item_id)
        note = movement_payload.note
        if note is not None:
            for action in ("add", "remove"):
                prefix = f"medication-box:{action}:"
                if note.startswith(prefix):
                    source_medication_box_id = note[len(prefix) :]
                    mapped_medication_box_id = medication_box_id_map.get(source_medication_box_id)
                    if mapped_medication_box_id is not None:
                        note = f"{prefix}{mapped_medication_box_id}"
                    break

        existing_by_command = db.scalar(
            select(StockMovement).where(
                StockMovement.item_id == mapped_item_id,
                StockMovement.command_id == movement_payload.command_id,
            )
        )
        if existing_by_command is not None:
            if existing_by_command.delta != movement_payload.delta or existing_by_command.note != note:
                existing_item = db.scalar(
                    select(Item).where(Item.id == mapped_item_id, Item.warehouse_id == warehouse_id)
                )
                if existing_item is not None and _item_kinds.get(movement_payload.item_id) == "medication":
                    _invalid_snapshot("Existing medication stock command conflicts with the snapshot")
            continue

        item = db.scalar(select(Item).where(Item.id == mapped_item_id, Item.warehouse_id == warehouse_id))
        if item is None:
            _invalid_snapshot(f"Item {movement_payload.item_id} not found for stock movement {movement_payload.id}")

        mapped_movement_id = movement_payload.id
        existing_movement = db.get(StockMovement, mapped_movement_id)
        if existing_movement is not None and existing_movement.warehouse_id != warehouse_id:
            mapped_movement_id = str(uuid.uuid4())

        db.add(
            StockMovement(
                id=mapped_movement_id,
                warehouse_id=warehouse_id,
                item_id=mapped_item_id,
                delta=movement_payload.delta,
                command_id=movement_payload.command_id,
                note=note,
                created_at=movement_payload.created_at,
            )
        )
        append_change_log(
            db,
            warehouse_id=warehouse_id,
            entity_type="stock",
            entity_id=mapped_item_id,
            action="import",
            payload={"delta": movement_payload.delta, "command_id": movement_payload.command_id},
        )
        stock_movements_upserted += 1

    for item_id, kind in _item_kinds.items():
        if kind != "medication":
            continue
        mapped_item_id = item_id_map[item_id]
        stock = int(
            db.scalar(
                select(func.coalesce(func.sum(StockMovement.delta), 0)).where(
                    StockMovement.warehouse_id == warehouse_id,
                    StockMovement.item_id == mapped_item_id,
                )
            )
            or 0
        )
        available_boxes = int(
            db.scalar(
                select(func.count(MedicationBox.id)).where(
                    MedicationBox.warehouse_id == warehouse_id,
                    MedicationBox.item_id == mapped_item_id,
                    MedicationBox.removed_at.is_(None),
                )
            )
            or 0
        )
        if stock != available_boxes:
            _invalid_snapshot(f"Imported medication item {item_id} stock does not match its physical boxes")

    append_change_log(
        db,
        warehouse_id=warehouse_id,
        entity_type="warehouse",
        entity_id=warehouse_id,
        action="import",
        payload={"updated_by": current_user.id},
    )

    db.commit()

    return WarehouseImportResponse(
        message="Import completed",
        boxes_upserted=boxes_upserted,
        items_upserted=items_upserted,
        stock_movements_upserted=stock_movements_upserted,
        medication_boxes_upserted=medication_boxes_upserted,
    )
