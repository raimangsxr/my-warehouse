"""PostgreSQL snapshot coverage: a report never mixes states from before and after a concurrent write."""

import os
import uuid

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.db import base as _db_base  # noqa: F401
from app.models.base import Base
from app.models.box import Box
from app.models.item import Item
from app.models.user import User
from app.models.warehouse import Warehouse
from app.services import inventory_report
from app.services.medication_box_operations import create_medication_box_records


@pytest.fixture()
def report_engine():
    admin_url = os.getenv("TEST_POSTGRES_URL")
    if not admin_url:
        if os.getenv("CI") == "true":
            pytest.fail("TEST_POSTGRES_URL is required in CI for inventory report snapshot tests")
        pytest.skip("TEST_POSTGRES_URL is required for inventory report snapshot tests")
    database_name = f"inventory_report_test_{uuid.uuid4().hex}"
    admin = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        connection.execute(text(f'CREATE DATABASE "{database_name}"'))
    engine = create_engine(
        make_url(admin_url).set(database=database_name).render_as_string(hide_password=False), pool_size=4
    )
    try:
        Base.metadata.create_all(engine)
        yield engine
    finally:
        engine.dispose()
        with admin.connect() as connection:
            connection.execute(text(f'DROP DATABASE "{database_name}" WITH (FORCE)'))
        admin.dispose()


def _seed(engine) -> tuple[str, str, str]:
    user_id, warehouse_id, box_id, item_id = (str(uuid.uuid4()) for _ in range(4))
    with Session(engine) as db:
        db.add(User(id=user_id, email=f"report-{user_id}@example.test", password_hash="x", display_name="Ana"))
        db.flush()
        db.add(Warehouse(id=warehouse_id, name="Snapshot", created_by=user_id))
        db.flush()
        db.add(Box(id=box_id, warehouse_id=warehouse_id, name="Botiquín", qr_token=f"qr-{box_id}",
                   short_code=box_id[:8], kind="medication"))
        db.flush()
        item = Item(id=item_id, warehouse_id=warehouse_id, box_id=box_id, name="Ibuprofeno")
        db.add(item)
        db.flush()
        create_medication_box_records(db, warehouse_id=warehouse_id, actor_user_id=user_id, item=item,
                                      expiry_month=1, expiry_year=2031, content_level="mucho",
                                      command_id="seed-medication-box")
        db.commit()
    return user_id, warehouse_id, item_id


def _generate_with_concurrent_write(engine, monkeypatch, user_id, warehouse_id, item_id):
    """Commit a new physical box (and its +1 stock) between the report's stock and box queries."""
    original_stock = inventory_report.stock_by_item

    def stock_then_concurrent_write(db, item_ids):
        stocks = original_stock(db, item_ids)
        with Session(engine) as writer:
            item = writer.get(Item, item_id)
            create_medication_box_records(writer, warehouse_id=warehouse_id, actor_user_id=user_id, item=item,
                                          expiry_month=6, expiry_year=2032, content_level="poco",
                                          command_id=f"concurrent-{uuid.uuid4().hex[:12]}")
            writer.commit()
        return stocks

    monkeypatch.setattr(inventory_report, "stock_by_item", stock_then_concurrent_write)
    with Session(engine) as db:
        user = db.get(User, user_id)
        db.execute(text("SELECT 1"))  # a request's dependencies have already opened a transaction
        return inventory_report.build_inventory_report(
            db, warehouse_id=warehouse_id, current_user=user, box_id=None, include_subboxes=True
        )


def test_report_reads_one_snapshot_despite_concurrent_write(report_engine, monkeypatch):
    user_id, warehouse_id, item_id = _seed(report_engine)

    report = _generate_with_concurrent_write(report_engine, monkeypatch, user_id, warehouse_id, item_id)

    [medication] = report.boxes[0].items
    assert medication.stock == 1
    assert len(medication.medication_boxes) == 1
    assert report.summary.total_units == 1
    assert report.generated_by == "Ana"


def test_without_snapshot_the_same_interleaving_is_incoherent(report_engine, monkeypatch):
    """Control: proves the interleaving above really exercises the isolation level."""
    user_id, warehouse_id, item_id = _seed(report_engine)
    monkeypatch.setattr(inventory_report, "begin_report_snapshot", lambda _db: None)

    report = _generate_with_concurrent_write(report_engine, monkeypatch, user_id, warehouse_id, item_id)

    [medication] = report.boxes[0].items
    assert medication.stock == 1
    assert len(medication.medication_boxes) == 2
