from sqlalchemy import text
from sqlalchemy.orm import Session


def lock_item_tombstone_key(db: Session, warehouse_id: str, item_id: str) -> None:
    """Serialize item commands with permanent deletion for this warehouse-scoped ID."""
    if db.get_bind().dialect.name == "postgresql":
        db.execute(
            text("SELECT pg_advisory_xact_lock(hashtextextended(:lock_key, 0))"),
            {"lock_key": f"item-tombstone:{warehouse_id}:{item_id}"},
        )
