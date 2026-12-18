"""PostgreSQL locking and idempotency checks for medication-box stock."""

from concurrent.futures import ThreadPoolExecutor
from threading import Barrier
from uuid import uuid4

from fastapi import HTTPException
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_sync_commit_order_postgres import create_pull_identity

from app.api.v1.endpoints.medication_boxes import (
    add_medication_box,
    remove_medication_box,
    update_medication_box,
)
from app.models.box import Box
from app.models.item import Item
from app.models.medication_box import MedicationBox
from app.models.stock_movement import StockMovement
from app.models.user import User
from app.schemas.medication_box import (
    MedicationBoxCreateRequest,
    MedicationBoxRemoveRequest,
    MedicationBoxUpdateRequest,
)

pytest_plugins = ("test_sync_commit_order_postgres",)


def create_medication_item(engine):
    user_id, warehouse_id = create_pull_identity(engine)
    box_id, item_id = str(uuid4()), str(uuid4())
    with Session(engine) as db:
        db.add(
            Box(
                id=box_id,
                warehouse_id=warehouse_id,
                name="Botiquín",
                kind="medication",
                qr_token=str(uuid4()),
                short_code=f"M{uuid4().hex[:5].upper()}",
            )
        )
        db.add(Item(id=item_id, warehouse_id=warehouse_id, box_id=box_id, name="Analgésico"))
        db.flush()
        physical_box = MedicationBox(
            warehouse_id=warehouse_id,
            item_id=item_id,
            expiry_month=12,
            expiry_year=2027,
            content_level="mucho",
            create_command_id=f"seed-create:{item_id}",
            created_by=user_id,
        )
        db.add(physical_box)
        db.add(
            StockMovement(
                warehouse_id=warehouse_id,
                item_id=item_id,
                delta=1,
                command_id=f"seed-stock:{item_id}",
                note="seed initial physical box",
            )
        )
        db.commit()
    return user_id, warehouse_id, item_id


def stock_and_available(engine, warehouse_id: str, item_id: str) -> tuple[int, int]:
    with Session(engine) as db:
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
        return stock, available


def test_postgres_serializes_box_changes_and_retries(postgres_app_db):
    engine = postgres_app_db
    user_id, warehouse_id, item_id = create_medication_item(engine)
    add_command = str(uuid4())
    add_payload = MedicationBoxCreateRequest(
        expiry_month=3,
        expiry_year=2028,
        content_level="poco",
        command_id=add_command,
    )
    with Session(engine) as db:
        user = db.get(User, user_id)
        added = add_medication_box(warehouse_id, item_id, add_payload, current_user=user, db=db)
    with Session(engine) as db:
        user = db.get(User, user_id)
        retried_add = add_medication_box(warehouse_id, item_id, add_payload, current_user=user, db=db)
    assert added.medication_box.id == retried_add.medication_box.id
    assert stock_and_available(engine, warehouse_id, item_id) == (2, 2)

    with Session(engine) as db:
        user = db.get(User, user_id)
        updated = update_medication_box(
            warehouse_id,
            item_id,
            added.medication_box.id,
            MedicationBoxUpdateRequest(content_level="mucho"),
            current_user=user,
            db=db,
        )
    assert updated.stock == 2
    assert stock_and_available(engine, warehouse_id, item_id) == (2, 2)

    barrier = Barrier(3)
    command_ids = [str(uuid4()), str(uuid4())]

    def remove(command_id):
        with Session(engine) as db:
            user = db.get(User, user_id)
            barrier.wait(timeout=10)
            try:
                response = remove_medication_box(
                    warehouse_id,
                    item_id,
                    added.medication_box.id,
                    MedicationBoxRemoveRequest(command_id=command_id),
                    current_user=user,
                    db=db,
                )
            except HTTPException as exc:
                return exc.status_code
            return response.stock

    with ThreadPoolExecutor(max_workers=2) as pool:
        futures = [pool.submit(remove, command_id) for command_id in command_ids]
        barrier.wait(timeout=10)
        results = [future.result(timeout=15) for future in futures]

    assert sorted(results) == [1, 409]
    assert stock_and_available(engine, warehouse_id, item_id) == (1, 1)
    successful_command = command_ids[results.index(1)]
    with Session(engine) as db:
        user = db.get(User, user_id)
        retried_remove = remove_medication_box(
            warehouse_id,
            item_id,
            added.medication_box.id,
            MedicationBoxRemoveRequest(command_id=successful_command),
            current_user=user,
            db=db,
        )
    assert retried_remove.stock == 1
    assert stock_and_available(engine, warehouse_id, item_id) == (1, 1)

    with Session(engine) as db:
        assert db.scalar(
            select(func.count(StockMovement.id)).where(
                StockMovement.warehouse_id == warehouse_id,
                StockMovement.item_id == item_id,
            )
        ) == 3
