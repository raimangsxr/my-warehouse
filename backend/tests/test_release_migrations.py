"""Exercise the release migration gate against disposable PostgreSQL databases."""

import os
import shutil
import subprocess
import sys
import uuid
from pathlib import Path

import pytest
from sqlalchemy import create_engine, text
from sqlalchemy.engine import make_url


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


def test_release_migrations_apply_to_empty_postgres(migration_checkout, migration_database):
    assert_succeeded(run_alembic(migration_checkout, migration_database, "history"))
    assert_succeeded(run_alembic(migration_checkout, migration_database, "upgrade", "head"))
    assert_succeeded(run_alembic(migration_checkout, migration_database, "current", "--check-heads"))


def test_release_migrations_upgrade_prior_revision(migration_checkout, migration_database):
    assert_succeeded(run_alembic(migration_checkout, migration_database, "upgrade", "20260307_0012"))
    assert_succeeded(run_alembic(migration_checkout, migration_database, "upgrade", "head"))
    assert_succeeded(run_alembic(migration_checkout, migration_database, "current", "--check-heads"))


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
