from sqlalchemy import text
from sqlalchemy.orm import Session

from app.models.change_log import ChangeLog


def wait_for_committed_change_log(db: Session) -> None:
    if db.get_bind().dialect.name == "postgresql":
        # SHARE conflicts with the ROW EXCLUSIVE lock held by uncommitted INSERTs.
        db.execute(text("LOCK TABLE change_log IN SHARE MODE"))


def append_change_log(
    db: Session,
    *,
    warehouse_id: str,
    entity_type: str,
    action: str,
    entity_id: str | None = None,
    entity_version: int | None = None,
    payload: dict | None = None,
) -> ChangeLog:
    entry = ChangeLog(
        warehouse_id=warehouse_id,
        entity_type=entity_type,
        entity_id=entity_id,
        action=action,
        entity_version=entity_version,
        payload_json=payload or {},
    )
    db.add(entry)
    return entry
