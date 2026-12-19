import importlib.util
from pathlib import Path

import pytest
from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, inspect, text
from sqlalchemy.exc import IntegrityError


def test_reorganization_migration_is_reversible_and_enforces_one_active_plan(tmp_path):
    migration_path = (
        Path(__file__).resolve().parents[1]
        / "alembic"
        / "versions"
        / "20261219_0022_box_content_reorganization.py"
    )
    module_spec = importlib.util.spec_from_file_location("reorganization_migration", migration_path)
    assert module_spec is not None and module_spec.loader is not None
    migration = importlib.util.module_from_spec(module_spec)
    module_spec.loader.exec_module(migration)

    engine = create_engine(f"sqlite:///{tmp_path / 'reorganization-migration.db'}")
    try:
        with engine.begin() as connection:
            connection.exec_driver_sql("CREATE TABLE users (id VARCHAR(36) PRIMARY KEY)")
            connection.exec_driver_sql("CREATE TABLE warehouses (id VARCHAR(36) PRIMARY KEY)")
            context = MigrationContext.configure(connection)
            with Operations.context(context):
                migration.upgrade()

            assert {"reorganization_plans", "reorganization_steps"} <= set(
                inspect(connection).get_table_names()
            )
            connection.execute(text("INSERT INTO users (id) VALUES ('user-1')"))
            connection.execute(text("INSERT INTO warehouses (id) VALUES ('warehouse-1')"))
            plan = text(
                "INSERT INTO reorganization_plans "
                "(id, warehouse_id, request_id, source_box_id, destination_box_id, created_by, "
                "status, version, confirmation_results, undo_results) "
                "VALUES (:id, 'warehouse-1', :request_id, 'source', 'destination', 'user-1', "
                ":status, 1, '{}', '{}')"
            )
            connection.execute(plan, {"id": "plan-active", "request_id": "request-1", "status": "active"})
            connection.execute(plan, {"id": "plan-cancelled", "request_id": "request-2", "status": "cancelled"})
            with pytest.raises(IntegrityError):
                connection.execute(
                    plan,
                    {"id": "plan-active-2", "request_id": "request-3", "status": "active"},
                )

            with Operations.context(context):
                migration.downgrade()

            assert "reorganization_plans" not in inspect(connection).get_table_names()
            assert "reorganization_steps" not in inspect(connection).get_table_names()
    finally:
        engine.dispose()
