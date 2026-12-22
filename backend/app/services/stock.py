import logging

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.stock_movement import StockMovement

logger = logging.getLogger(__name__)


def stock_by_item(db: Session, item_ids: list[str]) -> dict[str, int]:
    """Current stock of each item: the sum of its stock movements (items without any are omitted)."""
    if not item_ids:
        return {}
    rows = db.execute(
        select(StockMovement.item_id, func.coalesce(func.sum(StockMovement.delta), 0))
        .where(StockMovement.item_id.in_(item_ids))
        .group_by(StockMovement.item_id)
    ).all()
    return {item_id: int(stock) for item_id, stock in rows}


def initial_stock_command_id(item_id: str) -> str:
    return f"item-create:{item_id}"


def ensure_initial_stock_movement(
    db: Session,
    *,
    warehouse_id: str,
    item_id: str,
    initial_delta: int = 1,
) -> tuple[str, bool]:
    if initial_delta < 1:
        raise ValueError("initial_delta must be >= 1")

    command_id = initial_stock_command_id(item_id)
    existing = db.scalar(
        select(StockMovement).where(
            StockMovement.item_id == item_id,
            StockMovement.command_id == command_id,
        )
    )
    if existing is not None:
        logger.debug(
            "Initial stock movement already exists warehouse_id=%s item_id=%s command_id=%s",
            warehouse_id,
            item_id,
            command_id,
        )
        return command_id, False

    db.add(
        StockMovement(
            warehouse_id=warehouse_id,
            item_id=item_id,
            delta=initial_delta,
            command_id=command_id,
            note="Initial stock on item creation",
        )
    )
    logger.info(
        "Initial stock movement created warehouse_id=%s item_id=%s command_id=%s delta=%s",
        warehouse_id,
        item_id,
        command_id,
        initial_delta,
    )
    return command_id, True
