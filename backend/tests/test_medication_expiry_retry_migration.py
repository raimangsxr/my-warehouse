import importlib.util
from pathlib import Path

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, text
from sqlalchemy.exc import IntegrityError


def test_retry_limit_migration_preserves_existing_settings_and_enforces_range(tmp_path):
    migration_path = (
        Path(__file__).resolve().parents[1]
        / "alembic"
        / "versions"
        / "20261218_0020_medication_expiry_retry_policy.py"
    )
    module_spec = importlib.util.spec_from_file_location("medication_expiry_retry_migration", migration_path)
    assert module_spec is not None and module_spec.loader is not None
    migration = importlib.util.module_from_spec(module_spec)
    module_spec.loader.exec_module(migration)

    engine = create_engine(f"sqlite:///{tmp_path / 'retry-migration.db'}")
    try:
        with engine.begin() as connection:
            connection.exec_driver_sql(
                """
                CREATE TABLE medication_expiry_settings (
                    warehouse_id VARCHAR(36) NOT NULL PRIMARY KEY,
                    day_of_month INTEGER NOT NULL DEFAULT 1,
                    hour_of_day INTEGER NOT NULL DEFAULT 2,
                    updated_by VARCHAR(36),
                    created_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    updated_at DATETIME NOT NULL DEFAULT CURRENT_TIMESTAMP,
                    CONSTRAINT ck_medication_expiry_day CHECK (day_of_month BETWEEN 1 AND 28),
                    CONSTRAINT ck_medication_expiry_hour CHECK (hour_of_day BETWEEN 0 AND 23)
                )
                """
            )
            connection.execute(
                text("INSERT INTO medication_expiry_settings (warehouse_id) VALUES (:warehouse_id)"),
                {"warehouse_id": "existing-warehouse"},
            )
            context = MigrationContext.configure(connection)
            with Operations.context(context):
                migration.upgrade()

        with engine.connect() as connection:
            row = connection.execute(
                text(
                    "SELECT warehouse_id, day_of_month, hour_of_day, max_attempts "
                    "FROM medication_expiry_settings"
                )
            ).one()
            assert tuple(row) == ("existing-warehouse", 1, 2, 3)

        for value in (1, 10):
            with engine.begin() as connection:
                connection.execute(
                    text("UPDATE medication_expiry_settings SET max_attempts = :value"),
                    {"value": value},
                )

        for value in (0, 11):
            with pytest.raises(IntegrityError), engine.begin() as connection:
                connection.execute(
                    text("UPDATE medication_expiry_settings SET max_attempts = :value"),
                    {"value": value},
                )
    finally:
        engine.dispose()
