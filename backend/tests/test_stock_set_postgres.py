"""PostgreSQL compare-and-set coverage for simultaneous stock changes."""

import os
import uuid
from concurrent.futures import ThreadPoolExecutor
from threading import Barrier

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.api.v1.endpoints.items import set_stock
from app.db import base as _db_base  # noqa: F401
from app.models.base import Base
from app.models.box import Box
from app.models.item import Item
from app.models.stock_movement import StockMovement
from app.models.user import User
from app.models.warehouse import Warehouse
from app.schemas.item import StockSetRequest


@pytest.fixture()
def stock_set_engine():
    admin_url = os.getenv("TEST_POSTGRES_URL")
    if not admin_url:
        if os.getenv("CI") == "true":
            pytest.fail("TEST_POSTGRES_URL is required in CI for stock concurrency tests")
        pytest.skip("TEST_POSTGRES_URL is required for stock concurrency tests")
    database_name = f"stock_set_test_{uuid.uuid4().hex}"
    admin = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        connection.execute(text(f'CREATE DATABASE "{database_name}"'))
    engine = create_engine(make_url(admin_url).set(database=database_name).render_as_string(hide_password=False), pool_size=4)
    try:
        Base.metadata.create_all(engine)
        yield engine
    finally:
        engine.dispose()
        with admin.connect() as connection:
            connection.execute(text(f'DROP DATABASE "{database_name}" WITH (FORCE)'))
        admin.dispose()


def test_concurrent_stock_set_with_same_expected_value_allows_only_one_writer(stock_set_engine):
    user_id, warehouse_id, box_id, item_id = (str(uuid.uuid4()) for _ in range(4))
    with Session(stock_set_engine) as db:
        user = User(id=user_id, email=f"stock-{user_id}@example.test", password_hash="test")
        db.add(user)
        db.flush()
        db.add(Warehouse(id=warehouse_id, name="Stock concurrency", created_by=user_id))
        db.flush()
        db.add(
            Box(
                id=box_id,
                warehouse_id=warehouse_id,
                name="Stock box",
                qr_token=f"qr-{box_id}",
                short_code=box_id[:8],
                kind="normal",
            )
        )
        db.flush()
        db.add(Item(id=item_id, warehouse_id=warehouse_id, box_id=box_id, name="Item"))
        db.flush()
        db.add(
            StockMovement(
                warehouse_id=warehouse_id,
                item_id=item_id,
                delta=1,
                command_id="initial-stock-command",
            )
        )
        db.commit()

    barrier = Barrier(2)

    def attempt(target: int, command_id: str):
        with Session(stock_set_engine) as db:
            user = db.get(User, user_id)
            barrier.wait(timeout=10)
            try:
                response = set_stock(
                    warehouse_id,
                    item_id,
                    StockSetRequest(target_stock=target, expected_stock=1, command_id=command_id),
                    None,
                    user,
                    db,
                )
                return ("ok", response.stock)
            except HTTPException as exc:
                return ("http", exc.status_code, exc.detail)

    with ThreadPoolExecutor(max_workers=2) as pool:
        results = [
            pool.submit(attempt, 300, "concurrent-stock-300"),
            pool.submit(attempt, 500, "concurrent-stock-500"),
        ]
        outcomes = [result.result(timeout=20) for result in results]

    assert sum(outcome[0] == "ok" for outcome in outcomes) == 1
    conflicts = [outcome for outcome in outcomes if outcome[0] == "http"]
    assert len(conflicts) == 1
    assert conflicts[0][1] == 409
    assert conflicts[0][2]["current_stock"] in {300, 500}
    with Session(stock_set_engine) as db:
        stock = db.query(StockMovement.delta).filter(StockMovement.item_id == item_id).all()
        assert sum(row[0] for row in stock) in {300, 500}
