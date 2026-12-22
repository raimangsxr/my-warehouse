"""PostgreSQL locking and idempotency tests for transfer confirmation."""

import os
import time
import uuid
from concurrent.futures import ThreadPoolExecutor
from threading import Event
from urllib.parse import urlsplit

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine, func, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session, sessionmaker

from app.core.config import settings
from app.db import base as _db_base  # noqa: F401
from app.models.base import Base
from app.models.box import Box
from app.models.box_transfer import BoxTransfer
from app.models.item import Item
from app.models.membership import WAREHOUSE_ROLE_ADMINISTRATOR, Membership
from app.models.stock_movement import StockMovement
from app.models.user import User
from app.models.warehouse import Warehouse
from app.services import box_transfer_worker
from app.services.box_transfer import review_box_transfer
from app.services.box_transfer_confirmation import confirm_box_transfer
from app.services.box_transfer_guard import assert_transfer_write_allowed, lock_warehouse_for_write


@pytest.fixture()
def postgres_transfer_engine():
    admin_url = os.getenv("TEST_POSTGRES_URL")
    if not admin_url:
        if os.getenv("CI") == "true":
            pytest.fail("TEST_POSTGRES_URL is required in CI for box transfer concurrency tests")
        pytest.skip("TEST_POSTGRES_URL is required for PostgreSQL box transfer concurrency tests")

    database_name = f"box_transfer_test_{uuid.uuid4().hex}"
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


def seed_transfer(engine) -> dict[str, str]:
    values = {key: str(uuid.uuid4()) for key in ("user", "origin", "destination", "root", "item")}
    with Session(bind=engine) as db:
        db.add(User(id=values["user"], email=f"{values['user']}@example.test", password_hash="test-hash"))
        db.flush()
        db.add_all(
            [
                Warehouse(id=values["origin"], name="Origin", created_by=values["user"]),
                Warehouse(id=values["destination"], name="Destination", created_by=values["user"]),
                Membership(
                    user_id=values["user"],
                    warehouse_id=values["origin"],
                    role=WAREHOUSE_ROLE_ADMINISTRATOR,
                ),
                Membership(
                    user_id=values["user"],
                    warehouse_id=values["destination"],
                    role=WAREHOUSE_ROLE_ADMINISTRATOR,
                ),
                Box(
                    id=values["root"],
                    warehouse_id=values["origin"],
                    name="Transfer root",
                    qr_token=f"qr-{values['root']}",
                    short_code="TRF1",
                ),
                Item(
                    id=values["item"],
                    warehouse_id=values["origin"],
                    box_id=values["root"],
                    name="Transfer item",
                ),
            ]
        )
        db.flush()
        db.commit()
    return values


def current_review(engine, values: dict[str, str]):
    with Session(bind=engine) as db:
        return review_box_transfer(
            db,
            origin_warehouse_id=values["origin"],
            root_box_id=values["root"],
            destination_warehouse_id=values["destination"],
            current_user_id=values["user"],
        )


def confirm(engine, values: dict[str, str], fingerprint: str, key: str = "same-key") -> BoxTransfer:
    with Session(bind=engine) as db:
        return confirm_box_transfer(
            db,
            origin_warehouse_id=values["origin"],
            root_box_id=values["root"],
            destination_warehouse_id=values["destination"],
            requester_user_id=values["user"],
            idempotency_key=key,
            fingerprint=fingerprint,
        )


def test_transfer_confirmation_waits_for_prior_writer_and_rejects_stale_review(postgres_transfer_engine):
    values = seed_transfer(postgres_transfer_engine)
    reviewed = current_review(postgres_transfer_engine, values)
    writer_holds_lock = Event()
    allow_writer_commit = Event()

    def writer():
        with Session(bind=postgres_transfer_engine) as db:
            lock_warehouse_for_write(db, values["origin"])
            db.add(
                StockMovement(
                    warehouse_id=values["origin"],
                    item_id=values["item"],
                    delta=1,
                    command_id=f"writer-{uuid.uuid4().hex}",
                    note="concurrency fixture",
                )
            )
            writer_holds_lock.set()
            assert allow_writer_commit.wait(timeout=10)
            db.commit()

    with ThreadPoolExecutor(max_workers=2) as pool:
        writer_future = pool.submit(writer)
        assert writer_holds_lock.wait(timeout=10)
        confirmation_future = pool.submit(confirm, postgres_transfer_engine, values, reviewed.fingerprint)
        time.sleep(0.2)
        allow_writer_commit.set()
        writer_future.result(timeout=10)
        with pytest.raises(HTTPException) as stale:
            confirmation_future.result(timeout=10)

    assert stale.value.status_code == 409
    assert stale.value.detail["code"] == "transfer_review_stale"
    with Session(bind=postgres_transfer_engine) as db:
        assert db.scalar(select(BoxTransfer.id)) is None
        assert db.scalar(select(StockMovement.id)) is not None


def test_transfer_confirmation_is_idempotent_and_blocks_overlapping_writes(postgres_transfer_engine):
    values = seed_transfer(postgres_transfer_engine)
    fingerprint = current_review(postgres_transfer_engine, values).fingerprint
    first = confirm(postgres_transfer_engine, values, fingerprint)
    repeated = confirm(postgres_transfer_engine, values, fingerprint)
    assert repeated.id == first.id

    with pytest.raises(HTTPException) as reused_key:
        confirm(postgres_transfer_engine, values, "different-review", key="same-key")
    assert reused_key.value.status_code == 409

    with Session(bind=postgres_transfer_engine) as db, pytest.raises(HTTPException) as blocked_write:
        assert_transfer_write_allowed(db, warehouse_id=values["origin"], box_ids=[values["root"]])
    assert blocked_write.value.status_code == 409

    blocked_review = current_review(postgres_transfer_engine, values)
    assert blocked_review.blocked is True
    assert blocked_review.blockers[0].code == "overlapping_transfer"


def test_large_postgres_transfer_moves_subtree_without_parameter_boundaries(
    postgres_transfer_engine,
    monkeypatch,
    tmp_path,
    record_property,
):
    values = seed_transfer(postgres_transfer_engine)
    original_photo = tmp_path / values["origin"] / "items" / "large-transfer.png"
    original_photo.parent.mkdir(parents=True, exist_ok=True)
    original_photo.write_bytes(b"postgres-large-transfer-photo")
    with Session(bind=postgres_transfer_engine) as db:
        root_item = db.get(Item, values["item"])
        assert root_item is not None
        root_item.photo_url = f"/media/{values['origin']}/items/large-transfer.png"
        db.commit()
    extra_box_count = 1_200
    with Session(bind=postgres_transfer_engine) as db:
        boxes = [
            Box(
                id=str(uuid.uuid4()),
                warehouse_id=values["origin"],
                parent_box_id=values["root"],
                name=f"Shelf {index}",
                qr_token=f"qr-large-{uuid.uuid4()}",
                short_code=f"L{index:05d}",
            )
            for index in range(extra_box_count)
        ]
        db.add_all(boxes)
        db.flush()
        db.add_all(
            [
                Item(
                    id=str(uuid.uuid4()),
                    warehouse_id=values["origin"],
                    box_id=box.id,
                    name=f"Item {index}",
                )
                for index, box in enumerate(boxes)
            ]
        )
        db.commit()

    reviewed = current_review(postgres_transfer_engine, values)
    assert reviewed.box_count == extra_box_count + 1
    assert reviewed.item_count == extra_box_count + 1
    transfer = confirm(postgres_transfer_engine, values, reviewed.fingerprint, key="large-transfer")
    monkeypatch.setattr(box_transfer_worker, "SessionLocal", sessionmaker(bind=postgres_transfer_engine))
    monkeypatch.setattr(settings, "media_root", str(tmp_path))

    started_at = time.perf_counter()
    box_transfer_worker.process_box_transfer(transfer.id)
    elapsed_seconds = time.perf_counter() - started_at
    record_property("large_transfer_elapsed_seconds", round(elapsed_seconds, 3))

    with Session(bind=postgres_transfer_engine) as db:
        stored = db.get(BoxTransfer, transfer.id)
        assert stored is not None and stored.status == "completed", stored.error_message if stored else None
        assert stored.media_cleanup_completed_at is not None
        assert stored.total_boxes == extra_box_count + 1
        assert stored.total_items == extra_box_count + 1
        moved_item = db.get(Item, values["item"])
        assert moved_item is not None and moved_item.photo_url is not None
        destination_relative = urlsplit(moved_item.photo_url).path.removeprefix("/media/")
        assert (tmp_path / destination_relative).read_bytes() == b"postgres-large-transfer-photo"
        assert db.scalar(
            select(func.count()).select_from(Box).where(Box.warehouse_id == values["origin"])
        ) == 0
        assert db.scalar(
            select(func.count()).select_from(Item).where(Item.warehouse_id == values["origin"])
        ) == 0
        assert db.scalar(
            select(func.count()).select_from(Box).where(Box.warehouse_id == values["destination"])
        ) == extra_box_count + 1
        assert db.scalar(
            select(func.count()).select_from(Item).where(Item.warehouse_id == values["destination"])
        ) == extra_box_count + 1
    assert not original_photo.exists()
