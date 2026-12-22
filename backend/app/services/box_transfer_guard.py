from __future__ import annotations

from collections.abc import Iterable

from fastapi import HTTPException, status
from sqlalchemy import or_, select
from sqlalchemy.orm import Session

from app.models.box import Box
from app.models.box_transfer import BoxTransfer, TransferredEntityMarker
from app.models.item import Item
from app.models.warehouse import Warehouse
from app.services.box_transfer import ACTIVE_BOX_TRANSFER_STATUSES, load_subtree_boxes


def lock_warehouses(db: Session, warehouse_ids: Iterable[str]) -> set[str]:
    ordered_ids = sorted(set(warehouse_ids))
    if not ordered_ids:
        return set()
    rows = db.scalars(
        select(Warehouse.id)
        .where(Warehouse.id.in_(ordered_ids))
        .order_by(Warehouse.id)
        # Serialize warehouse writes while allowing foreign-key checks from append-only sync rows.
        .with_for_update(key_share=True)
    ).all()
    return set(rows)


def lock_warehouse_for_write(db: Session, warehouse_id: str) -> None:
    if warehouse_id not in lock_warehouses(db, [warehouse_id]):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Warehouse not found")


def find_transferred_marker(
    db: Session,
    *,
    warehouse_id: str,
    entity_type: str,
    entity_id: str,
) -> TransferredEntityMarker | None:
    return db.get(TransferredEntityMarker, (warehouse_id, entity_type, entity_id))


def transfer_blocker_for_entities(
    db: Session,
    *,
    warehouse_id: str,
    box_ids: Iterable[str] = (),
    item_ids: Iterable[str] = (),
    include_box_descendants: bool = False,
) -> tuple[str, str] | None:
    """Return (reason, display name) for an origin-only transfer marker or active sub-tree lock."""
    requested_box_ids = set(box_ids)
    requested_item_ids = set(item_ids)

    for entity_type, entity_ids in (("box", requested_box_ids), ("item", requested_item_ids)):
        for entity_id in entity_ids:
            marker = find_transferred_marker(
                db,
                warehouse_id=warehouse_id,
                entity_type=entity_type,
                entity_id=entity_id,
            )
            if marker is not None:
                return "transferred", marker.entity_name

    if include_box_descendants:
        for box_id in list(requested_box_ids):
            requested_box_ids.update(
                box.id for box in load_subtree_boxes(db, warehouse_id, box_id)
            )

    item_rows = list(
        db.scalars(
            select(Item).where(
                Item.warehouse_id == warehouse_id,
                Item.id.in_(requested_item_ids),
            )
        ).all()
    ) if requested_item_ids else []
    requested_box_ids.update(item.box_id for item in item_rows)

    active_transfers = list(
        db.scalars(
            select(BoxTransfer).where(
                BoxTransfer.origin_warehouse_id == warehouse_id,
                BoxTransfer.status.in_(ACTIVE_BOX_TRANSFER_STATUSES),
            )
        ).all()
    )
    for transfer in active_transfers:
        active_box_ids = {
            box.id for box in load_subtree_boxes(db, warehouse_id, transfer.root_box_id)
        }
        if requested_box_ids & active_box_ids:
            box = next(
                (row for row in item_rows if row.box_id in active_box_ids),
                None,
            )
            display_name = box.name if box is not None else "Caja"
            if requested_box_ids & active_box_ids:
                direct_box = db.scalar(
                    select(Box).where(
                        Box.warehouse_id == warehouse_id,
                        Box.id.in_(requested_box_ids & active_box_ids),
                    )
                )
                if direct_box is not None:
                    display_name = direct_box.name
            return "in_transfer", display_name
    return None


def assert_transfer_write_allowed(
    db: Session,
    *,
    warehouse_id: str,
    box_ids: Iterable[str] = (),
    item_ids: Iterable[str] = (),
    include_box_descendants: bool = False,
) -> None:
    lock_warehouse_for_write(db, warehouse_id)
    blocker = transfer_blocker_for_entities(
        db,
        warehouse_id=warehouse_id,
        box_ids=box_ids,
        item_ids=item_ids,
        include_box_descendants=include_box_descendants,
    )
    if blocker is None:
        return
    reason, _name = blocker
    detail = (
        "El elemento ya se trasladó a otro almacén; el cambio no se aplicó."
        if reason == "transferred"
        else "Caja en traslado"
    )
    raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail=detail)


def assert_warehouse_has_no_active_transfer(db: Session, warehouse_id: str) -> None:
    lock_warehouse_for_write(db, warehouse_id)
    active_id = db.scalar(
        select(BoxTransfer.id)
        .where(
            or_(
                BoxTransfer.origin_warehouse_id == warehouse_id,
                BoxTransfer.destination_warehouse_id == warehouse_id,
            ),
            BoxTransfer.status.in_(ACTIVE_BOX_TRANSFER_STATUSES),
        )
        .limit(1)
    )
    if active_id is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No se puede modificar el almacén mientras hay un traslado activo.",
        )
