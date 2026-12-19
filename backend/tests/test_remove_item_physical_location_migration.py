import importlib.util
from pathlib import Path

from alembic.migration import MigrationContext
from alembic.operations import Operations
from sqlalchemy import create_engine, inspect, text


def test_item_physical_location_migration_preserves_data_and_downgrades_empty(tmp_path):
    migration_path = (
        Path(__file__).resolve().parents[1]
        / "alembic"
        / "versions"
        / "20261219_0021_remove_item_physical_location.py"
    )
    module_spec = importlib.util.spec_from_file_location("remove_item_location_migration", migration_path)
    assert module_spec is not None and module_spec.loader is not None
    migration = importlib.util.module_from_spec(module_spec)
    module_spec.loader.exec_module(migration)

    engine = create_engine(f"sqlite:///{tmp_path / 'item-location-migration.db'}")
    try:
        with engine.begin() as connection:
            connection.exec_driver_sql(
                """
                CREATE TABLE boxes (
                    id VARCHAR(36) PRIMARY KEY,
                    name VARCHAR(120) NOT NULL,
                    physical_location VARCHAR(255)
                )
                """
            )
            connection.exec_driver_sql(
                """
                CREATE TABLE items (
                    id VARCHAR(36) PRIMARY KEY,
                    warehouse_id VARCHAR(36) NOT NULL,
                    box_id VARCHAR(36) NOT NULL,
                    name VARCHAR(160) NOT NULL,
                    description VARCHAR(1000),
                    photo_url VARCHAR(500),
                    physical_location VARCHAR(255),
                    tags JSON NOT NULL,
                    aliases JSON NOT NULL,
                    search_document TEXT,
                    version INTEGER NOT NULL,
                    stock INTEGER NOT NULL
                )
                """
            )
            connection.execute(
                text(
                    "INSERT INTO boxes (id, name, physical_location) "
                    "VALUES ('box-1', 'Armario', 'Pared norte')"
                )
            )
            connection.execute(
                text(
                    "INSERT INTO items (id, warehouse_id, box_id, name, description, photo_url, "
                    "physical_location, tags, aliases, search_document, version, stock) "
                    "VALUES ('item-1', 'warehouse-1', 'box-1', 'Café', 'Molido', 'photo.jpg', "
                    "'Cajón viejo', '[\"cocina\"]', '[\"molinillo\"]', 'documento antiguo', 4, 7)"
                )
            )
            context = MigrationContext.configure(connection)
            with Operations.context(context):
                migration.upgrade()

            assert "physical_location" not in {
                column["name"] for column in inspect(connection).get_columns("items")
            }
            assert connection.execute(
                text(
                    "SELECT warehouse_id, box_id, name, description, photo_url, tags, aliases, "
                    "search_document, version, stock FROM items WHERE id = 'item-1'"
                )
            ).one() == (
                "warehouse-1",
                "box-1",
                "Café",
                "Molido",
                "photo.jpg",
                '["cocina"]',
                '["molinillo"]',
                "cafe molido molinillo cocina",
                4,
                7,
            )
            assert connection.execute(
                text("SELECT physical_location FROM boxes WHERE id = 'box-1'")
            ).scalar_one() == "Pared norte"

            with Operations.context(context):
                migration.downgrade()

        with engine.connect() as connection:
            assert "physical_location" in {
                column["name"] for column in inspect(connection).get_columns("items")
            }
            assert connection.execute(
                text("SELECT physical_location, search_document FROM items WHERE id = 'item-1'")
            ).one() == (None, "cafe molido molinillo cocina")
            assert connection.execute(
                text("SELECT physical_location FROM boxes WHERE id = 'box-1'")
            ).scalar_one() == "Pared norte"
    finally:
        engine.dispose()
