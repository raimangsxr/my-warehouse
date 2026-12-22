"""Exercise the release migration gate against disposable PostgreSQL databases."""

import os
import shutil
import subprocess
import sys
import uuid
from pathlib import Path

import pytest
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.engine import make_url
from sqlalchemy.exc import IntegrityError

BACKEND_DIR = Path(__file__).parents[1]


@pytest.fixture()
def migration_database():
    admin_url = os.getenv("TEST_POSTGRES_URL")
    if not admin_url:
        if os.getenv("CI") == "true":
            pytest.fail("TEST_POSTGRES_URL is required in CI for migration tests")
        pytest.skip("TEST_POSTGRES_URL is required for PostgreSQL migration tests")

    database_name = f"migration_test_{uuid.uuid4().hex}"
    admin = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    with admin.connect() as connection:
        connection.execute(text(f'CREATE DATABASE "{database_name}"'))
    try:
        yield make_url(admin_url).set(database=database_name).render_as_string(hide_password=False)
    finally:
        with admin.connect() as connection:
            connection.execute(text(f'DROP DATABASE "{database_name}" WITH (FORCE)'))
        admin.dispose()


@pytest.fixture()
def migration_checkout(tmp_path):
    checkout = tmp_path / "backend"
    checkout.mkdir()
    shutil.copy(BACKEND_DIR / "alembic.ini", checkout)
    shutil.copytree(BACKEND_DIR / "alembic", checkout / "alembic")
    return checkout


def run_alembic(checkout, database_url, *args):
    env = os.environ.copy()
    env["DATABASE_URL"] = database_url
    env["PYTHONPATH"] = str(BACKEND_DIR)
    return subprocess.run(
        [sys.executable, "-m", "alembic", *args],
        cwd=checkout,
        env=env,
        capture_output=True,
        text=True,
        check=False,
    )


def assert_succeeded(result):
    assert result.returncode == 0, result.stdout + result.stderr


def assert_item_search_schema(engine):
    with engine.connect() as connection:
        inspector = inspect(connection)
        stock_set_columns = {column["name"] for column in inspector.get_columns("stock_set_commands")}
        assert {"item_id", "command_id", "expected_stock", "target_stock"} <= stock_set_columns
        assert {
            "uq_stock_set_commands_item_command",
            "ck_stock_set_expected_range",
            "ck_stock_set_target_range",
        } <= {
            constraint["name"]
            for constraint in inspector.get_unique_constraints("stock_set_commands")
            + inspector.get_check_constraints("stock_set_commands")
        }
        highlighted_note = next(
            column for column in inspector.get_columns("items")
            if column["name"] == "highlight_note"
        )
        assert highlighted_note["nullable"] is True
        assert highlighted_note["type"].length == 40
        draft_note = next(
            column for column in inspector.get_columns("intake_drafts")
            if column["name"] == "highlight_note"
        )
        assert draft_note["nullable"] is True
        assert draft_note["type"].length == 40

        column = next(
            column for column in inspector.get_columns("items")
            if column["name"] == "search_document"
        )
        assert column["nullable"] is True

        extension = connection.execute(
            text("SELECT 1 FROM pg_extension WHERE extname = 'pg_trgm'")
        ).scalar_one_or_none()
        assert extension == 1

        indexes = set(
            connection.execute(
                text("SELECT indexname FROM pg_indexes WHERE tablename = 'items'")
            ).scalars()
        )
        assert {
            "ix_items_search_document_trgm",
            "ix_items_name_lower_trgm",
            "ix_items_warehouse_search_document_null",
        } <= indexes

        trigger = connection.execute(
            text(
                "SELECT 1 FROM pg_trigger "
                "WHERE tgname = 'items_invalidate_stale_search_document' "
                "AND NOT tgisinternal"
            )
        ).scalar_one_or_none()
        assert trigger == 1


def assert_reorganization_schema_and_uniqueness(engine):
    with engine.begin() as connection:
        index_definition = connection.execute(
            text(
                "SELECT indexdef FROM pg_indexes "
                "WHERE tablename = 'reorganization_plans' "
                "AND indexname = 'uq_reorganization_plans_active_warehouse'"
            )
        ).scalar_one()
        assert "UNIQUE" in index_definition
        assert "WHERE" in index_definition and "status" in index_definition and "active" in index_definition

        connection.execute(
            text(
                "INSERT INTO users (id, email, password_hash) "
                "VALUES ('reorg-user', 'reorg@example.test', 'hash')"
            )
        )
        connection.execute(
            text(
                "INSERT INTO warehouses (id, name, created_by) "
                "VALUES ('reorg-warehouse', 'Reorganization test', 'reorg-user')"
            )
        )
        insert_plan = text(
            "INSERT INTO reorganization_plans "
            "(id, warehouse_id, request_id, source_box_id, destination_box_id, created_by, "
            "status, version, confirmation_results, undo_results) "
            "VALUES (:id, 'reorg-warehouse', :request_id, 'source', 'destination', 'reorg-user', "
            ":status, 1, '{}'::json, '{}'::json)"
        )
        connection.execute(
            insert_plan,
            {"id": "reorg-active-1", "request_id": "request-1", "status": "active"},
        )
        with pytest.raises(IntegrityError), connection.begin_nested():
            connection.execute(
                insert_plan,
                {"id": "reorg-active-2", "request_id": "request-2", "status": "active"},
            )
        connection.execute(
            insert_plan,
            {"id": "reorg-cancelled", "request_id": "request-3", "status": "cancelled"},
        )


def test_release_migrations_apply_to_empty_postgres(migration_checkout, migration_database):
    assert_succeeded(run_alembic(migration_checkout, migration_database, "history"))
    assert_succeeded(run_alembic(migration_checkout, migration_database, "upgrade", "head"))
    assert_succeeded(run_alembic(migration_checkout, migration_database, "current", "--check-heads"))

    engine = create_engine(migration_database)
    assert_item_search_schema(engine)
    assert_reorganization_schema_and_uniqueness(engine)
    assert_box_transfer_schema(engine)
    engine.dispose()


def test_release_migrations_upgrade_prior_revision(migration_checkout, migration_database):
    assert_succeeded(run_alembic(migration_checkout, migration_database, "upgrade", "20260307_0012"))
    assert_succeeded(run_alembic(migration_checkout, migration_database, "upgrade", "head"))
    assert_succeeded(run_alembic(migration_checkout, migration_database, "current", "--check-heads"))


def test_item_search_migration_backfills_and_invalidates_legacy_write(
    migration_checkout,
    migration_database,
):
    assert_succeeded(
        run_alembic(migration_checkout, migration_database, "upgrade", "20260820_0014")
    )
    engine = create_engine(migration_database)
    with engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO users (id, email, password_hash) "
                "VALUES ('user-1', 'user@example.test', 'hash')"
            )
        )
        connection.execute(
            text(
                "INSERT INTO warehouses (id, name, created_by) "
                "VALUES ('warehouse-1', 'Test', 'user-1')"
            )
        )
        connection.execute(
            text(
                "INSERT INTO boxes (id, warehouse_id, name, qr_token, short_code) "
                "VALUES ('box-1', 'warehouse-1', 'Kitchen', 'qr-1', 'K1')"
            )
        )
        connection.execute(
            text(
                "INSERT INTO items (id, warehouse_id, box_id, name, description, "
                "physical_location, tags, aliases) VALUES "
                "('item-1', 'warehouse-1', 'box-1', 'Café Ñandú', 'Vitrina', "
                "'Estante 4', CAST(:tags AS json), CAST(:aliases AS json))"
            ),
            {"tags": '["decoración"]', "aliases": '["Vasija"]'},
        )

    assert_succeeded(run_alembic(migration_checkout, migration_database, "upgrade", "head"))
    assert_item_search_schema(engine)

    with engine.begin() as connection:
        document = connection.execute(
            text("SELECT search_document FROM items WHERE id = 'item-1'")
        ).scalar_one()
        assert document == "cafe n\u0303andu vitrina vasija decoracion"
        assert connection.execute(
            text("SELECT kind FROM boxes WHERE id = 'box-1'")
        ).scalar_one() == "normal"

        connection.execute(
            text("UPDATE items SET description = 'Cambio heredado' WHERE id = 'item-1'")
        )
        stale_document = connection.execute(
            text("SELECT search_document FROM items WHERE id = 'item-1'")
        ).scalar_one_or_none()
        assert stale_document is None
        assert connection.execute(
            text("SELECT description FROM items WHERE id = 'item-1'")
        ).scalar_one() == "Cambio heredado"

        connection.execute(
            text("UPDATE items SET highlight_note = 'Caja azul' WHERE id = 'item-1'")
        )
        stale_document = connection.execute(
            text("SELECT search_document FROM items WHERE id = 'item-1'")
        ).scalar_one_or_none()
        assert stale_document is None

    engine.dispose()


def test_item_physical_location_migration_preserves_data_and_downgrades_empty(
    migration_checkout,
    migration_database,
):
    assert_succeeded(
        run_alembic(migration_checkout, migration_database, "upgrade", "20261218_0020")
    )
    engine = create_engine(migration_database)
    with engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO users (id, email, password_hash) "
                "VALUES ('user-1', 'user-1@example.test', 'hash')"
            )
        )
        connection.execute(
            text(
                "INSERT INTO warehouses (id, name, created_by) "
                "VALUES ('warehouse-1', 'Test', 'user-1')"
            )
        )
        connection.execute(
            text(
                "INSERT INTO boxes (id, warehouse_id, name, physical_location, qr_token, short_code) "
                "VALUES ('box-1', 'warehouse-1', 'Kitchen', 'Box location', 'qr-1', 'K1')"
            )
        )
        connection.execute(
            text(
                "INSERT INTO items (id, warehouse_id, box_id, name, description, photo_url, "
                "physical_location, tags, aliases, version) VALUES "
                "('item-1', 'warehouse-1', 'box-1', 'Café', 'Grinder', 'photo.jpg', "
                "'Shelf to discard', CAST(:tags AS json), CAST(:aliases AS json), 4)"
            ),
            {"tags": '["kitchen"]', "aliases": '["coffee mill"]'},
        )
        connection.execute(
            text(
                "INSERT INTO stock_movements (id, warehouse_id, item_id, delta, command_id) "
                "VALUES ('movement-1', 'warehouse-1', 'item-1', 7, 'migration-test')"
            )
        )

    assert_succeeded(run_alembic(migration_checkout, migration_database, "upgrade", "head"))
    assert "physical_location" not in {
        column["name"] for column in inspect(engine).get_columns("items")
    }
    with engine.connect() as connection:
        assert connection.execute(
            text(
                "SELECT warehouse_id, box_id, name, description, photo_url, tags, aliases, "
                "search_document, version FROM items WHERE id = 'item-1'"
            )
        ).one() == (
            "warehouse-1",
            "box-1",
            "Café",
            "Grinder",
            "photo.jpg",
            ["kitchen"],
            ["coffee mill"],
            "cafe grinder coffee mill kitchen",
            4,
        )
        assert connection.execute(
            text("SELECT physical_location FROM boxes WHERE id = 'box-1'")
        ).scalar_one() == "Box location"
        assert connection.execute(
            text("SELECT delta FROM stock_movements WHERE id = 'movement-1'")
        ).scalar_one() == 7

    assert_succeeded(
        run_alembic(migration_checkout, migration_database, "downgrade", "20261218_0020")
    )
    with engine.begin() as connection:
        assert connection.execute(
            text("SELECT physical_location, search_document FROM items WHERE id = 'item-1'")
        ).one() == (None, "cafe grinder coffee mill kitchen")
        connection.execute(
            text(
                "UPDATE items SET name = 'Café restored', physical_location = 'Legacy shelf' "
                "WHERE id = 'item-1'"
            )
        )
        assert connection.execute(
            text("SELECT search_document FROM items WHERE id = 'item-1'")
        ).scalar_one_or_none() is None
        assert connection.execute(
            text("SELECT physical_location FROM boxes WHERE id = 'box-1'")
        ).scalar_one() == "Box location"

    assert_succeeded(run_alembic(migration_checkout, migration_database, "upgrade", "head"))
    with engine.connect() as connection:
        assert "physical_location" not in {
            column["name"] for column in inspect(connection).get_columns("items")
        }
        assert connection.execute(
            text("SELECT name, search_document FROM items WHERE id = 'item-1'")
        ).one() == ("Café restored", "cafe restored grinder coffee mill kitchen")
        assert connection.execute(
            text("SELECT delta FROM stock_movements WHERE id = 'movement-1'")
        ).scalar_one() == 7
    engine.dispose()


def test_legacy_export_imports_on_postgres_with_item_location_ignored(
    migration_checkout,
    migration_database,
):
    from fastapi.testclient import TestClient
    from sqlalchemy.orm import Session

    from app.db.session import get_db
    from app.main import app

    assert_succeeded(run_alembic(migration_checkout, migration_database, "upgrade", "head"))
    engine = create_engine(migration_database)

    def override_get_db():
        with Session(engine) as db:
            yield db

    previous_override = app.dependency_overrides.get(get_db)
    app.dependency_overrides[get_db] = override_get_db
    try:
        with TestClient(app) as client:
            signup = client.post(
                "/api/auth/signup",
                json={
                    "email": f"legacy-import-{uuid.uuid4().hex}@example.test",
                    "password": "password123",
                    "display_name": "Legacy import",
                },
            )
            assert signup.status_code == 201
            login = client.post(
                "/api/auth/login",
                json={"email": signup.json()["email"], "password": "password123"},
            )
            assert login.status_code == 200
            headers = {"Authorization": f"Bearer {login.json()['access_token']}"}

            target = client.post("/api/warehouses", json={"name": "Target"}, headers=headers)
            assert target.status_code == 201, target.text
            target_warehouse_id = target.json()["id"]
            source_box_id = str(uuid.uuid4())
            source_item_id = str(uuid.uuid4())
            legacy_export = {
                "schema_version": 2,
                "exported_at": "2026-12-19T00:00:00Z",
                "warehouse": {"id": str(uuid.uuid4()), "name": "Legacy source"},
                "boxes": [
                    {
                        "id": source_box_id,
                        "parent_box_id": None,
                        "name": "Legacy box",
                        "description": None,
                        "physical_location": "Box shelf 4",
                        "short_code": "LEGACY1",
                        "qr_token": str(uuid.uuid4()),
                        "is_inbound": False,
                        "kind": "normal",
                        "version": 1,
                        "deleted_at": None,
                    }
                ],
                "items": [
                    {
                        "id": source_item_id,
                        "box_id": source_box_id,
                        "name": "Legacy item",
                        "description": "Imported from an older export",
                        "photo_url": None,
                        "physical_location": "Old item shelf",
                        "tags": ["legacy"],
                        "aliases": [],
                        "version": 3,
                        "deleted_at": None,
                    }
                ],
                "stock_movements": [
                    {
                        "id": str(uuid.uuid4()),
                        "item_id": source_item_id,
                        "delta": 2,
                        "command_id": "legacy-stock-command",
                        "note": None,
                        "created_at": "2026-12-19T00:00:00Z",
                    }
                ],
                "medication_boxes": [],
            }
            imported = client.post(
                f"/api/warehouses/{target_warehouse_id}/import",
                json=legacy_export,
                headers=headers,
            )
            assert imported.status_code == 200, imported.text
            assert imported.json()["boxes_upserted"] == 1
            assert imported.json()["items_upserted"] == 1

            items = client.get(f"/api/warehouses/{target_warehouse_id}/items", headers=headers)
            assert items.status_code == 200
            assert len(items.json()) == 1
            assert items.json()[0]["name"] == "Legacy item"
            assert items.json()[0]["stock"] == 2
            assert "physical_location" not in items.json()[0]

            boxes = client.get(f"/api/warehouses/{target_warehouse_id}/boxes/tree", headers=headers)
            assert boxes.status_code == 200
            legacy_box = next(node["box"] for node in boxes.json() if node["box"]["name"] == "Legacy box")
            assert legacy_box["physical_location"] == "Box shelf 4"

            exported = client.get(f"/api/warehouses/{target_warehouse_id}/export", headers=headers)
            assert exported.status_code == 200
            assert "physical_location" not in exported.json()["items"][0]
            assert legacy_box["physical_location"] == "Box shelf 4"
    finally:
        if previous_override is None:
            app.dependency_overrides.pop(get_db, None)
        else:
            app.dependency_overrides[get_db] = previous_override
        engine.dispose()


def test_release_migrations_reject_broken_revision(migration_checkout, migration_database):
    revision = migration_checkout / "alembic/versions/20260820_0014_user_default_warehouse.py"
    source = revision.read_text()
    revision.write_text(source.replace('down_revision = "20260820_0013"', 'down_revision = "missing"'))

    result = run_alembic(migration_checkout, migration_database, "history")
    assert result.returncode != 0
    assert "missing" in result.stderr


def test_release_migrations_reject_failed_upgrade(migration_checkout, migration_database):
    revision = migration_checkout / "alembic/versions/20260820_0014_user_default_warehouse.py"
    source = revision.read_text()
    revision.write_text(
        source.replace(
            "def upgrade() -> None:\n",
            "def upgrade() -> None:\n    raise RuntimeError('broken migration')\n",
        )
    )

    assert_succeeded(run_alembic(migration_checkout, migration_database, "history"))
    result = run_alembic(migration_checkout, migration_database, "upgrade", "head")
    assert result.returncode != 0
    assert "broken migration" in result.stderr


def test_activity_index_migration_upgrades_and_downgrades(migration_checkout, migration_database):
    assert_succeeded(run_alembic(migration_checkout, migration_database, "upgrade", "head"))
    expected = {"ix_activity_events_warehouse_created_id", "ix_activity_events_warehouse_entity_created"}

    def activity_indexes():
        engine = create_engine(migration_database)
        try:
            with engine.connect() as connection:
                return {
                    row[0]
                    for row in connection.execute(
                        text("SELECT indexname FROM pg_indexes WHERE tablename = 'activity_events'")
                    )
                }
        finally:
            engine.dispose()

    assert expected <= activity_indexes()
    assert_succeeded(run_alembic(migration_checkout, migration_database, "downgrade", "20261212_0015"))
    assert not expected & activity_indexes()
    assert_succeeded(run_alembic(migration_checkout, migration_database, "upgrade", "head"))
    assert expected <= activity_indexes()


def assert_box_transfer_schema(engine):
    with engine.connect() as connection:
        inspector = inspect(connection)
        private_upload_columns = {
            column["name"] for column in inspector.get_columns("private_media_uploads")
        }
        assert {"warehouse_id", "relative_path", "uploaded_by", "expires_at"} == private_upload_columns
        conflict_columns = {column["name"] for column in inspector.get_columns("sync_conflicts")}
        assert "reason" in conflict_columns
        transfer_columns = {column["name"] for column in inspector.get_columns("box_transfers")}
        assert {
            "origin_warehouse_id",
            "destination_warehouse_id",
            "root_box_id",
            "root_box_name",
            "requested_by_user_id",
            "idempotency_key_hash",
            "review_fingerprint",
            "status",
            "total_boxes",
            "prepared_boxes",
            "total_items",
            "prepared_items",
            "total_photos",
            "prepared_photos",
            "error_message",
            "started_at",
            "finished_at",
            "media_manifest_json",
            "media_cleanup_completed_at",
        } <= transfer_columns
        transfer_constraints = {
            constraint["name"]
            for constraint in inspector.get_check_constraints("box_transfers")
            + inspector.get_unique_constraints("box_transfers")
        }
        assert {
            "ck_box_transfers_status",
            "ck_box_transfers_box_progress",
            "ck_box_transfers_item_progress",
            "ck_box_transfers_photo_progress",
            "uq_box_transfers_idempotency",
        } <= transfer_constraints

        marker_columns = {
            column["name"] for column in inspector.get_columns("transferred_entity_markers")
        }
        assert marker_columns == {
            "warehouse_id",
            "entity_type",
            "entity_id",
            "entity_name",
            "transferred_at",
        }
        assert inspector.get_pk_constraint("transferred_entity_markers")["constrained_columns"] == [
            "warehouse_id",
            "entity_type",
            "entity_id",
        ]
        marker_checks = {
            constraint["name"]
            for constraint in inspector.get_check_constraints("transferred_entity_markers")
        }
        assert "ck_transferred_entity_markers_type" in marker_checks

    with engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO users (id, email, password_hash) VALUES "
                "('transfer-user', 'transfer-user@example.test', 'hash')"
            )
        )
        connection.execute(
            text(
                "INSERT INTO warehouses (id, name, created_by) VALUES "
                "('transfer-origin', 'Origin', 'transfer-user'), "
                "('transfer-destination', 'Destination', 'transfer-user')"
            )
        )
        insert_transfer = text(
            "INSERT INTO box_transfers (id, origin_warehouse_id, destination_warehouse_id, root_box_id, "
            "requested_by_user_id, idempotency_key_hash, review_fingerprint) VALUES "
            "(:id, 'transfer-origin', 'transfer-destination', 'root-box', 'transfer-user', 'key-hash', 'fingerprint')"
        )
        connection.execute(insert_transfer, {"id": "transfer-valid"})

    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(insert_transfer, {"id": "transfer-duplicate-key"})
    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO box_transfers (id, origin_warehouse_id, destination_warehouse_id, root_box_id, "
                "requested_by_user_id, idempotency_key_hash, review_fingerprint, prepared_boxes) VALUES "
                "('transfer-invalid-progress', 'transfer-origin', 'transfer-destination', 'other-root', "
                "'transfer-user', 'other-key', 'fingerprint', 1)"
            )
        )
    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO transferred_entity_markers (warehouse_id, entity_type, entity_id, entity_name) "
                "VALUES ('transfer-origin', 'other', 'private-id', 'Must reject')"
            )
        )
    with engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO transferred_entity_markers (warehouse_id, entity_type, entity_id, entity_name) "
                "VALUES ('transfer-origin', 'item', 'private-item', 'Taladro')"
            )
        )
def test_item_tombstone_migration_enforces_warehouse_item_pair_and_downgrades(
    migration_checkout,
    migration_database,
):
    assert_succeeded(run_alembic(migration_checkout, migration_database, "upgrade", "head"))
    engine = create_engine(migration_database)
    with engine.begin() as connection:
        connection.execute(
            text(
                "INSERT INTO users (id, email, password_hash) VALUES "
                "('user-1', 'user-1@example.test', 'hash'), ('user-2', 'user-2@example.test', 'hash')"
            )
        )
        connection.execute(
            text(
                "INSERT INTO warehouses (id, name, created_by) VALUES "
                "('warehouse-1', 'One', 'user-1'), ('warehouse-2', 'Two', 'user-2')"
            )
        )
        connection.execute(
            text(
                "INSERT INTO item_tombstones (warehouse_id, item_id) VALUES "
                "('warehouse-1', 'same-item'), ('warehouse-2', 'same-item')"
            )
        )

    with pytest.raises(IntegrityError), engine.begin() as connection:
        connection.execute(
            text("INSERT INTO item_tombstones (warehouse_id, item_id) VALUES ('warehouse-1', 'same-item')")
        )

    with engine.connect() as connection:
        columns = {column["name"] for column in inspect(connection).get_columns("item_tombstones")}
        assert columns == {"warehouse_id", "item_id", "purged_at"}

    engine.dispose()
    assert_succeeded(run_alembic(migration_checkout, migration_database, "downgrade", "20261216_0016"))
    engine = create_engine(migration_database)
    try:
        with engine.connect() as connection:
            assert "item_tombstones" not in inspect(connection).get_table_names()
    finally:
        engine.dispose()
    assert_succeeded(run_alembic(migration_checkout, migration_database, "upgrade", "head"))
