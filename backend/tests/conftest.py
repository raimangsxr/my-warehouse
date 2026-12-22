import os
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

os.environ["DATABASE_URL"] = "sqlite:///./test.db"
os.environ["JWT_SECRET"] = "test-secret"

from sqlalchemy.orm import Session

from app.db import base as _db_base  # noqa: F401
from app.db.session import engine, get_db
from app.main import app
from app.models.base import Base
from app.models.item import Item
from app.services.box_transfer_workers import shutdown_box_transfer_workers
from app.services.intake_workers import shutdown_batch_workers
from app.services.search import build_search_document

TEST_DB_FILES = [Path("test.db"), Path("test.db-shm"), Path("test.db-wal")]


@pytest.fixture(autouse=True)
def setup_db():
    shutdown_batch_workers(timeout_seconds=2.0)
    shutdown_box_transfer_workers(timeout_seconds=2.0)
    engine.dispose()
    for path in TEST_DB_FILES:
        if path.exists():
            path.unlink()
    Base.metadata.create_all(bind=engine)
    yield
    shutdown_batch_workers(timeout_seconds=2.0)
    shutdown_box_transfer_workers(timeout_seconds=2.0)
    engine.dispose()
    for path in TEST_DB_FILES:
        if path.exists():
            path.unlink()


@pytest.fixture()
def client() -> TestClient:
    def override_get_db():
        db = Session(bind=engine)
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as c:
        yield c
    app.dependency_overrides.clear()


@pytest.fixture()
def assert_item_search_document_current():
    def assert_current(item_id: str) -> None:
        with Session(bind=engine) as db:
            item = db.get(Item, item_id)
            assert item is not None
            assert item.search_document == build_search_document(
                name=item.name,
                description=item.description,
                highlight_note=item.highlight_note,
                aliases=item.aliases,
                tags=item.tags,
            )

    return assert_current
