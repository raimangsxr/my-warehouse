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
        column = next(
            column
            for column in inspect(connection).get_columns("items")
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


def test_release_migrations_apply_to_empty_postgres(migration_checkout, migration_database):
    assert_succeeded(run_alembic(migration_checkout, migration_database, "history"))
    assert_succeeded(run_alembic(migration_checkout, migration_database, "upgrade", "head"))
    assert_succeeded(run_alembic(migration_checkout, migration_database, "current", "--check-heads"))

    engine = create_engine(migration_database)
    assert_item_search_schema(engine)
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
        assert document == "cafe n\u0303andu vitrina vasija decoracion estante 4"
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
