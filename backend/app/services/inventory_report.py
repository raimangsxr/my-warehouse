"""Builds the formal inventory report of a warehouse or of one box (and, optionally, its sub-boxes).

The report is read in a fixed number of queries whatever its size, and on PostgreSQL inside one
REPEATABLE READ read-only transaction so the summary, boxes and items describe the same instant.
"""

import logging
from collections import defaultdict
from datetime import UTC, datetime

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.box import Box
from app.models.item import Item
from app.models.medication_box import MedicationBox
from app.models.user import User
from app.models.warehouse import Warehouse
from app.schemas.inventory_report import (
    InventoryReportBox,
    InventoryReportItem,
    InventoryReportMedicationBox,
    InventoryReportResponse,
    InventoryReportScope,
    InventoryReportScopeBox,
    InventoryReportSummary,
    InventoryReportWarehouse,
)
from app.services.search import normalize_search_text
from app.services.stock import stock_by_item

logger = logging.getLogger(__name__)

_MAX_DEPTH = 128


def spanish_sort_key(name: str, tiebreak: str = "") -> tuple[str, str, str]:
    """Case- and accent-insensitive order in which «ñ» follows «n», then the exact text, then an id."""
    return (normalize_search_text(name), name, tiebreak)


def begin_report_snapshot(db: Session) -> None:
    """On PostgreSQL, start a fresh REPEATABLE READ read-only transaction for the report queries."""
    if db.get_bind().dialect.name != "postgresql":
        return
    # Dependencies (authentication, membership) already ran in the current transaction, and the
    # isolation level can only be set at the start of one.
    db.commit()
    db.connection(
        execution_options={"isolation_level": "REPEATABLE READ", "postgresql_readonly": True}
    )


def _ordered_boxes(
    boxes: list[Box], root_ids: list[str], include_descendants: bool
) -> list[tuple[Box, int]]:
    """Depth-first order of the given roots: inbound box first, then siblings by Spanish name order."""
    by_id = {box.id: box for box in boxes}
    children: dict[str, list[Box]] = defaultdict(list)
    for box in boxes:
        if box.parent_box_id and box.parent_box_id in by_id:
            children[box.parent_box_id].append(box)

    def sibling_key(box: Box):
        return (not box.is_inbound, *spanish_sort_key(box.name, box.id))

    ordered: list[tuple[Box, int]] = []
    visited: set[str] = set()

    def visit(box: Box, depth: int) -> None:
        if box.id in visited or depth > _MAX_DEPTH:
            return
        visited.add(box.id)
        ordered.append((box, depth))
        if include_descendants:
            for child in sorted(children.get(box.id, []), key=sibling_key):
                visit(child, depth + 1)

    for root in sorted((by_id[root_id] for root_id in root_ids), key=sibling_key):
        visit(root, 0)
    return ordered


def _path(by_id: dict[str, Box], box_id: str) -> list[str]:
    path: list[str] = []
    cursor: str | None = box_id
    seen: set[str] = set()
    while cursor and cursor not in seen and len(path) < _MAX_DEPTH:
        seen.add(cursor)
        node = by_id.get(cursor)
        if node is None:
            break
        path.append(node.name)
        cursor = node.parent_box_id
    path.reverse()
    return path


def build_inventory_report(
    db: Session,
    *,
    warehouse_id: str,
    current_user: User,
    box_id: str | None,
    include_subboxes: bool,
) -> InventoryReportResponse:
    begin_report_snapshot(db)

    warehouse = db.get(Warehouse, warehouse_id)
    if warehouse is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Warehouse not found")

    boxes = list(
        db.scalars(
            select(Box).where(Box.warehouse_id == warehouse_id, Box.deleted_at.is_(None))
        ).all()
    )
    by_id = {box.id: box for box in boxes}

    scope_box: Box | None = None
    if box_id is not None:
        scope_box = by_id.get(box_id)
        if scope_box is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Box not found")
        ordered = _ordered_boxes(boxes, [scope_box.id], include_subboxes)
    else:
        roots = [box.id for box in boxes if not box.parent_box_id or box.parent_box_id not in by_id]
        ordered = _ordered_boxes(boxes, roots, True)

    box_ids = [box.id for box, _depth in ordered]
    items = (
        list(
            db.scalars(
                select(Item).where(
                    Item.warehouse_id == warehouse_id,
                    Item.box_id.in_(box_ids),
                    Item.deleted_at.is_(None),
                )
            ).all()
        )
        if box_ids
        else []
    )
    item_ids = [item.id for item in items]
    stocks = stock_by_item(db, item_ids)

    medication_by_item: dict[str, list[MedicationBox]] = defaultdict(list)
    if item_ids:
        for medication_box in db.scalars(
            select(MedicationBox).where(
                MedicationBox.warehouse_id == warehouse_id,
                MedicationBox.item_id.in_(item_ids),
                MedicationBox.removed_at.is_(None),
            )
        ).all():
            medication_by_item[medication_box.item_id].append(medication_box)

    items_by_box: dict[str, list[Item]] = defaultdict(list)
    for item in items:
        items_by_box[item.box_id].append(item)

    report_boxes: list[InventoryReportBox] = []
    total_units = 0
    for box, depth in ordered:
        report_items: list[InventoryReportItem] = []
        for item in sorted(items_by_box.get(box.id, []), key=lambda it: spanish_sort_key(it.name, it.id)):
            stock = stocks.get(item.id, 0)
            total_units += stock
            physical = sorted(
                medication_by_item.get(item.id, []),
                key=lambda mb: (mb.expiry_year, mb.expiry_month, mb.created_at, mb.id),
            )
            report_items.append(
                InventoryReportItem(
                    id=item.id,
                    name=item.name,
                    description=item.description,
                    highlight_note=item.highlight_note,
                    photo_url=item.photo_url,
                    tags=list(item.tags or []),
                    stock=stock,
                    created_at=item.created_at,
                    updated_at=item.updated_at,
                    medication_boxes=[
                        InventoryReportMedicationBox(
                            id=mb.id,
                            expiry_month=mb.expiry_month,
                            expiry_year=mb.expiry_year,
                            content_level=mb.content_level,
                        )
                        for mb in physical
                    ],
                )
            )
        report_boxes.append(
            InventoryReportBox(
                id=box.id,
                name=box.name,
                path=_path(by_id, box.id),
                depth=depth,
                kind=box.kind,
                is_inbound=box.is_inbound,
                items=report_items,
            )
        )

    scope = InventoryReportScope(kind="warehouse")
    if scope_box is not None:
        scope = InventoryReportScope(
            kind="box",
            include_subboxes=include_subboxes,
            box=InventoryReportScopeBox(
                id=scope_box.id,
                name=scope_box.name,
                path=_path(by_id, scope_box.id),
                short_code=scope_box.short_code,
                qr_token=scope_box.qr_token,
                kind=scope_box.kind,
            ),
        )

    logger.info(
        "Inventory report generated warehouse_id=%s box_id=%s include_subboxes=%s boxes=%s items=%s user_id=%s",
        warehouse_id,
        box_id,
        include_subboxes,
        len(report_boxes),
        len(items),
        current_user.id,
    )
    return InventoryReportResponse(
        generated_at=datetime.now(UTC),
        generated_by=(current_user.display_name or "").strip() or current_user.email,
        warehouse=InventoryReportWarehouse(id=warehouse.id, name=warehouse.name),
        scope=scope,
        summary=InventoryReportSummary(
            box_count=len(report_boxes), item_count=len(items), total_units=total_units
        ),
        boxes=report_boxes,
    )
