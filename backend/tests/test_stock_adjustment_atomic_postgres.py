"""Concurrent stock adjustments against an isolated PostgreSQL schema."""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.v1.endpoints.items import adjust_stock
from app.models.activity_event import ActivityEvent
from app.models.box import Box
from app.models.change_log import ChangeLog
from app.models.item import Item
from app.models.stock_movement import StockMovement
from app.models.user import User
from app.schemas.item import StockAdjustRequest
from test_sync_commit_order_postgres import create_pull_identity

pytest_plugins = ("test_sync_commit_order_postgres",)


def test_concurrent_adjustments_and_duplicate_command(postgres_app_db):
    engine = postgres_app_db
    user_id, warehouse_id = create_pull_identity(engine)
    box_id, item_id = str(uuid4()), str(uuid4())
    with Session(engine) as db:
        db.add(Box(id=box_id, warehouse_id=warehouse_id, name="Box",
                   qr_token=str(uuid4()), short_code="BOX"))
        db.add(Item(id=item_id, warehouse_id=warehouse_id, box_id=box_id, name="Item"))
        db.commit()

    duplicate_id, other_id = str(uuid4()), str(uuid4())
    barrier = Barrier(3)

    def run(command_id):
        with Session(engine) as db:
            user = db.get(User, user_id)
            barrier.wait(timeout=10)
            return adjust_stock(
                warehouse_id=warehouse_id,
                item_id=item_id,
                payload=StockAdjustRequest(delta=1, command_id=command_id),
                current_user=user,
                db=db,
            ).stock

    with ThreadPoolExecutor(max_workers=3) as pool:
        futures = [pool.submit(run, command_id)
                   for command_id in (duplicate_id, duplicate_id, other_id)]
        results = [future.result(timeout=15) for future in futures]

    assert max(results) == 2
    with Session(engine) as db:
        assert db.scalar(select(func.count()).select_from(StockMovement).where(
            StockMovement.item_id == item_id,
        )) == 2
        assert db.scalar(select(func.count()).select_from(ChangeLog).where(
            ChangeLog.entity_type == "stock", ChangeLog.entity_id == item_id,
        )) == 2
        assert db.scalar(select(func.count()).select_from(ActivityEvent).where(
            ActivityEvent.event_type == "stock.adjusted", ActivityEvent.entity_id == item_id,
        )) == 2
