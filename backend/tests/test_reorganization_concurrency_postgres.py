"""PostgreSQL locking tests for guided reorganization operations."""

import os
import uuid
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from sqlalchemy import create_engine, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.api.v1.endpoints.items import delete_item, update_item
from app.api.v1.endpoints.reorganization import confirm_group
from app.db import base as _db_base  # noqa: F401
from app.models.activity_event import ActivityEvent
from app.models.base import Base
from app.models.box import Box
from app.models.change_log import ChangeLog
from app.models.item import Item
from app.models.membership import WAREHOUSE_ROLE_ADMINISTRATOR, Membership
from app.models.reorganization import ReorganizationPlan, ReorganizationStep
from app.models.user import User
from app.models.warehouse import Warehouse
from app.schemas.item import ItemUpdateRequest
from app.schemas.reorganization import ReorganizationConfirmationRequest


@pytest.fixture()
def postgres_engine():
    admin_url = os.getenv("TEST_POSTGRES_URL")
    if not admin_url:
        if os.getenv("CI") == "true":
            pytest.fail("TEST_POSTGRES_URL is required in CI for reorganization concurrency tests")
        pytest.skip("TEST_POSTGRES_URL is required for PostgreSQL reorganization concurrency tests")

    database_name = f"reorganization_test_{uuid.uuid4().hex}"
    admin_engine = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    with admin_engine.connect() as connection:
        connection.execute(text(f'CREATE DATABASE "{database_name}"'))
    database_url = make_url(admin_url).set(database=database_name).render_as_string(hide_password=False)
    engine = create_engine(database_url, pool_size=8, max_overflow=8)
    try:
        Base.metadata.create_all(bind=engine)
        yield engine
    finally:
        engine.dispose()
        with admin_engine.connect() as connection:
            connection.execute(text(f'DROP DATABASE "{database_name}" WITH (FORCE)'))
        admin_engine.dispose()


def seed_reorganization(engine) -> dict[str, str]:
    values = {key: str(uuid.uuid4()) for key in ("user", "warehouse", "source", "destination", "alternate", "item", "plan", "step")}
    with Session(bind=engine) as db:
        db.add(
            User(
                id=values["user"],
                email=f"{values['user']}@example.test",
                password_hash="test-hash",
            )
        )
        db.flush()
        db.add(
            Warehouse(
                id=values["warehouse"],
                name="Concurrency warehouse",
                created_by=values["user"],
            )
        )
        db.add(
            Membership(
                user_id=values["user"],
                warehouse_id=values["warehouse"],
                role=WAREHOUSE_ROLE_ADMINISTRATOR,
            )
        )
        for key, name, code in (
            ("source", "Origen", "SRC1"),
            ("destination", "Destino", "DST1"),
            ("alternate", "Destino manual", "ALT1"),
        ):
            db.add(
                Box(
                    id=values[key],
                    warehouse_id=values["warehouse"],
                    parent_box_id=None,
                    name=name,
                    qr_token=f"qr-{values[key]}",
                    short_code=code,
                    kind="normal",
                    is_inbound=False,
                )
            )
        db.flush()
        item = Item(
            id=values["item"],
            warehouse_id=values["warehouse"],
            box_id=values["source"],
            name="Taladro",
        )
        plan = ReorganizationPlan(
            id=values["plan"],
            warehouse_id=values["warehouse"],
            request_id=f"request-{values['plan']}",
            source_box_id=values["source"],
            destination_box_id=values["destination"],
            created_by=values["user"],
        )
        db.add_all((item, plan))
        db.flush()
        values["item_version"] = str(item.version)
        db.add(
            ReorganizationStep(
                id=values["step"],
                plan_id=values["plan"],
                item_id=values["item"],
                source_box_id=values["source"],
                destination_box_id=values["destination"],
                item_version=item.version,
            )
        )
        db.commit()
    return values


def run_together(first, second):
    barrier = Barrier(2)

    def run(operation):
        barrier.wait(timeout=10)
        return operation()

    with ThreadPoolExecutor(max_workers=2) as pool:
        first_result = pool.submit(run, first)
        second_result = pool.submit(run, second)
        return first_result.result(timeout=30), second_result.result(timeout=30)


def test_simultaneous_confirmation_with_same_id_moves_once(postgres_engine):
    values = seed_reorganization(postgres_engine)
    payload = ReorganizationConfirmationRequest(
        confirmation_id="same-confirmation-id-123",
        selected_step_ids=[values["step"]],
    )

    def confirm():
        with Session(bind=postgres_engine) as db:
            return confirm_group(
                warehouse_id=values["warehouse"],
                plan_id=values["plan"],
                payload=payload,
                _membership=None,
                current_user=User(id=values["user"], email="admin@example.test", password_hash="hash"),
                db=db,
            )

    first, second = run_together(confirm, confirm)
    assert {first.idempotent_replay, second.idempotent_replay} == {False, True}
    assert first.applied_step_ids == second.applied_step_ids == [values["step"]]
    with Session(bind=postgres_engine) as db:
        item = db.get(Item, values["item"])
        step = db.get(ReorganizationStep, values["step"])
        assert item is not None and item.box_id == values["destination"]
        assert step is not None and step.status == "done"
        assert db.scalar(
            select(ActivityEvent.id).where(
                ActivityEvent.entity_id == values["item"],
                ActivityEvent.event_type == "item.moved",
            )
        ) is not None
        assert len(
            db.scalars(
                select(ChangeLog.seq).where(
                    ChangeLog.entity_id == values["item"],
                    ChangeLog.action == "update",
                )
            ).all()
        ) == 1


def test_confirmation_serializes_with_manual_move_without_losing_either_result(postgres_engine):
    values = seed_reorganization(postgres_engine)
    payload = ReorganizationConfirmationRequest(
        confirmation_id="manual-race-confirm-123",
        selected_step_ids=[values["step"]],
    )

    def confirm():
        with Session(bind=postgres_engine) as db:
            return confirm_group(
                warehouse_id=values["warehouse"],
                plan_id=values["plan"],
                payload=payload,
                _membership=None,
                current_user=User(id=values["user"], email="admin@example.test", password_hash="hash"),
                db=db,
            )

    def manual_move():
        with Session(bind=postgres_engine) as db:
            return update_item(
                warehouse_id=values["warehouse"],
                item_id=values["item"],
                payload=ItemUpdateRequest(box_id=values["alternate"]),
                _membership=None,
                current_user=User(id=values["user"], email="admin@example.test", password_hash="hash"),
                db=db,
            )

    confirmed, moved = run_together(confirm, manual_move)
    assert moved.box_id == values["alternate"]
    with Session(bind=postgres_engine) as db:
        item = db.get(Item, values["item"])
        step = db.get(ReorganizationStep, values["step"])
        assert item is not None and item.box_id == values["alternate"]
        assert step is not None and step.status in ("done", "conflict")
        if step.status == "conflict":
            assert confirmed.conflict_step_ids == [values["step"]]
        else:
            assert confirmed.applied_step_ids == [values["step"]]
        move_count = len(
            db.scalars(
                select(ActivityEvent.id).where(
                    ActivityEvent.entity_id == values["item"],
                    ActivityEvent.event_type == "item.moved",
                )
            ).all()
        )
        assert move_count in (1, 2)


def test_confirmation_serializes_with_trash_without_resurrecting_item(postgres_engine):
    values = seed_reorganization(postgres_engine)
    payload = ReorganizationConfirmationRequest(
        confirmation_id="trash-race-confirm-123",
        selected_step_ids=[values["step"]],
    )

    def confirm():
        with Session(bind=postgres_engine) as db:
            return confirm_group(
                warehouse_id=values["warehouse"],
                plan_id=values["plan"],
                payload=payload,
                _membership=None,
                current_user=User(id=values["user"], email="admin@example.test", password_hash="hash"),
                db=db,
            )

    def trash():
        with Session(bind=postgres_engine) as db:
            return delete_item(
                warehouse_id=values["warehouse"],
                item_id=values["item"],
                _membership=None,
                current_user=User(id=values["user"], email="admin@example.test", password_hash="hash"),
                db=db,
            )

    confirmed, deleted = run_together(confirm, trash)
    assert deleted.message == "Item moved to trash"
    with Session(bind=postgres_engine) as db:
        item = db.scalar(select(Item).where(Item.id == values["item"]))
        step = db.get(ReorganizationStep, values["step"])
        assert item is not None and item.deleted_at is not None
        assert step is not None and step.status in ("done", "conflict")
        if step.status == "conflict":
            assert confirmed.conflict_step_ids == [values["step"]]
        else:
            assert confirmed.applied_step_ids == [values["step"]]
        assert db.scalar(
            select(ActivityEvent.id).where(
                ActivityEvent.entity_id == values["item"],
                ActivityEvent.event_type == "item.deleted",
            )
        ) is not None
