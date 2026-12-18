from sqlalchemy.orm import Session

from app.models.item import Item
from app.models.medication_box import MedicationBox
from app.models.stock_movement import StockMovement
from app.services.activity import record_activity
from app.services.sync_log import append_change_log


def create_medication_box_records(
    db: Session,
    *,
    warehouse_id: str,
    actor_user_id: str,
    item: Item,
    expiry_month: int,
    expiry_year: int,
    content_level: str,
    command_id: str,
) -> MedicationBox:
    """Record one available physical box and its stock/sync history in the caller's transaction."""
    physical_box = MedicationBox(
        warehouse_id=warehouse_id,
        item_id=item.id,
        expiry_month=expiry_month,
        expiry_year=expiry_year,
        content_level=content_level,
        create_command_id=command_id,
        created_by=actor_user_id,
    )
    db.add(physical_box)
    db.flush()

    db.add(
        StockMovement(
            warehouse_id=warehouse_id,
            item_id=item.id,
            delta=1,
            command_id=command_id,
            note=f"medication-box:add:{physical_box.id}",
        )
    )
    append_change_log(
        db,
        warehouse_id=warehouse_id,
        entity_type="medication_box",
        entity_id=physical_box.id,
        action="create",
        entity_version=physical_box.version,
        payload={
            "item_id": item.id,
            "expiry_month": expiry_month,
            "expiry_year": expiry_year,
            "content_level": content_level,
            "removed_at": None,
        },
    )
    record_activity(
        db,
        warehouse_id=warehouse_id,
        actor_user_id=actor_user_id,
        event_type="medication_box.created",
        entity_type="item",
        entity_id=item.id,
        metadata={"medication_box_id": physical_box.id},
    )
    append_change_log(
        db,
        warehouse_id=warehouse_id,
        entity_type="stock",
        entity_id=item.id,
        action="adjust",
        payload={
            "delta": 1,
            "command_id": command_id,
            "medication_box_id": physical_box.id,
        },
    )
    return physical_box
