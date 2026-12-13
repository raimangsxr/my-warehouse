"""Run a deterministic item-search benchmark against a disposable local PostgreSQL database."""

from __future__ import annotations

import argparse
from datetime import UTC, datetime, timedelta
import json
import math
from pathlib import Path
import sys
import time
import uuid
from urllib.parse import urlsplit

from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, insert, text
from sqlalchemy.orm import Session

BACKEND_DIR = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(BACKEND_DIR))

from app.api.deps import get_current_user, get_db, require_warehouse_membership  # noqa: E402
from app.api.v1.endpoints.items import router as items_router  # noqa: E402
from app.db import base as _db_base  # noqa: E402,F401
from app.models.base import Base  # noqa: E402
from app.models.box import Box  # noqa: E402
from app.models.item import Item  # noqa: E402
from app.models.item_favorite import ItemFavorite  # noqa: E402
from app.models.stock_movement import StockMovement  # noqa: E402
from app.models.user import User  # noqa: E402
from app.models.warehouse import Warehouse  # noqa: E402

NAMESPACE = uuid.UUID("72dfdfd6-d1d6-4b9e-b7f4-e52ed483b957")
WAREHOUSE_ID = str(uuid.uuid5(NAMESPACE, "benchmark-warehouse"))
USER_ID = str(uuid.uuid5(NAMESPACE, "benchmark-user"))
BASE_TIME = datetime(2026, 1, 1, tzinfo=UTC)
ITEM_COUNT = 10_000
EXPLAIN_PROBE_EXTRA_ITEMS = 10_000
SEARCH_CASES = {
    "title": "bench-title",
    "description": "bench-description",
    "alias": "bench-alias",
    "tag": "bench-tag",
    "location": "bench-location",
    "box_path": "bench-path-box",
}


def stable_id(kind: str, index: int | str) -> str:
    return str(uuid.uuid5(NAMESPACE, f"{kind}-{index}"))


def validate_database_url(database_url: str) -> None:
    parsed = urlsplit(database_url)
    database_name = parsed.path.lstrip("/")
    if parsed.scheme not in {"postgresql", "postgresql+psycopg"}:
        raise SystemExit("The benchmark requires a PostgreSQL URL.")
    if parsed.hostname not in {"localhost", "127.0.0.1", "::1"}:
        raise SystemExit("The benchmark only accepts a local PostgreSQL host.")
    if database_name != "search_bench":
        raise SystemExit("Use a disposable local database named 'search_bench'.")


def create_fixture(engine: object) -> tuple[User, str]:
    user = User(
        id=USER_ID,
        email="search-benchmark@example.invalid",
        password_hash="unused",
        display_name="Search benchmark",
    )
    warehouse = Warehouse(id=WAREHOUSE_ID, name="Search benchmark", created_by=USER_ID)
    regular_box_ids = [stable_id("box", index) for index in range(40)]
    path_parent_id = stable_id("box", "path-parent")
    path_box_id = stable_id("box", "path-target")

    with Session(engine) as db:
        db.add(user)
        db.flush()
        db.add(warehouse)
        db.flush()
        boxes = [
            Box(
                id=box_id,
                warehouse_id=WAREHOUSE_ID,
                parent_box_id=None,
                name=f"Zona {index:02d}",
                qr_token=stable_id("qr", index),
                short_code=f"Z{index:03d}",
                is_inbound=False,
            )
            for index, box_id in enumerate(regular_box_ids)
        ]
        boxes.extend(
            [
                Box(
                    id=path_parent_id,
                    warehouse_id=WAREHOUSE_ID,
                    parent_box_id=None,
                    name="Benchmark root",
                    qr_token=stable_id("qr", "path-parent"),
                    short_code="PARENT1",
                    is_inbound=False,
                ),
                Box(
                    id=path_box_id,
                    warehouse_id=WAREHOUSE_ID,
                    parent_box_id=path_parent_id,
                    name="bench-path-box",
                    qr_token=stable_id("qr", "path-target"),
                    short_code="PATH001",
                    is_inbound=False,
                ),
            ]
        )
        db.add_all(boxes)
        db.flush()

        rows: list[dict[str, object]] = []
        for index in range(ITEM_COUNT):
            item_id = stable_id("item", index)
            box_id = path_box_id if index == 5 else regular_box_ids[index % len(regular_box_ids)]
            row: dict[str, object] = {
                "id": item_id,
                "warehouse_id": WAREHOUSE_ID,
                "box_id": box_id,
                "name": f"Objeto de inventario {index:05d}",
                "description": None,
                "photo_url": None,
                "physical_location": None,
                "tags": [],
                "aliases": [],
                "version": 1,
                "deleted_at": None,
                "created_at": BASE_TIME + timedelta(seconds=index),
                "updated_at": BASE_TIME + timedelta(seconds=index),
            }
            if index == 0:
                row["name"] = "bench-title"
            elif index == 1:
                row["description"] = "bench-description"
            elif index == 2:
                row["aliases"] = ["bench-alias"]
            elif index == 3:
                row["tags"] = ["bench-tag"]
            elif index == 4:
                row["physical_location"] = "bench-location"
            if "search_document" in Item.__table__.columns:
                row["search_document"] = build_projection_for_benchmark(row)
            rows.append(row)

        db.execute(insert(Item), rows)
        db.execute(
            insert(StockMovement),
            [
                {
                    "id": stable_id("stock", index),
                    "warehouse_id": WAREHOUSE_ID,
                    "item_id": stable_id("item", index),
                    "delta": 1,
                    "command_id": "benchmark-initial-stock",
                    "note": None,
                    "created_at": BASE_TIME + timedelta(seconds=index),
                    "updated_at": BASE_TIME + timedelta(seconds=index),
                }
                for index in range(ITEM_COUNT)
            ],
        )
        db.execute(
            insert(ItemFavorite),
            [
                {"user_id": USER_ID, "item_id": stable_id("item", index)}
                for index in (0, 2, 4)
            ],
        )
        db.commit()
    return (
        User(
            id=USER_ID,
            email="search-benchmark@example.invalid",
            password_hash="unused",
            display_name="Search benchmark",
        ),
        path_box_id,
    )


def build_projection_for_benchmark(row: dict[str, object]) -> str:
    """Use the same projection helper as ORM writes."""
    from app.models.item import build_search_document

    return build_search_document(
        name=str(row["name"]),
        description=row["description"],
        aliases=row["aliases"],
        tags=row["tags"],
        physical_location=row["physical_location"],
    )


def make_client(engine: object, user: User) -> TestClient:
    app = FastAPI()
    app.include_router(items_router, prefix="/api")

    def override_db():
        with Session(engine) as db:
            yield db

    app.dependency_overrides[get_db] = override_db
    app.dependency_overrides[get_current_user] = lambda: user
    app.dependency_overrides[require_warehouse_membership] = lambda: object()
    return TestClient(app)


def percentile(samples_ms: list[float], percentile_value: float) -> float:
    ordered = sorted(samples_ms)
    return ordered[max(0, math.ceil(len(ordered) * percentile_value) - 1)]


def run_benchmark(client: TestClient, iterations: int, warmup: int) -> dict[str, object]:
    result: dict[str, object] = {}
    for label, query in SEARCH_CASES.items():
        params = {"q": query}
        for _ in range(warmup):
            response = client.get(f"/api/warehouses/{WAREHOUSE_ID}/items", params=params)
            response.raise_for_status()

        samples_ms: list[float] = []
        final_ids: list[str] = []
        for _ in range(iterations):
            started = time.perf_counter()
            response = client.get(f"/api/warehouses/{WAREHOUSE_ID}/items", params=params)
            samples_ms.append((time.perf_counter() - started) * 1000)
            response.raise_for_status()
            rows = response.json()
            final_ids = [row["id"] for row in rows]

        result[label] = {
            "query": query,
            "iterations": iterations,
            "p50_ms": round(percentile(samples_ms, 0.5), 3),
            "p95_ms": round(percentile(samples_ms, 0.95), 3),
            "result_count": len(final_ids),
            "ordered_ids": final_ids,
        }
    return result


def explain_selective_search(engine: object) -> list[str]:
    with engine.begin() as connection:
        connection.exec_driver_sql("ANALYZE items")
        return list(
            connection.execute(
                text(
                    """
                    EXPLAIN (ANALYZE, BUFFERS, FORMAT TEXT)
                    SELECT id
                    FROM items
                    WHERE warehouse_id = :warehouse_id
                      AND (search_document LIKE :pattern OR search_document IS NULL)
                    """
                ),
                {"warehouse_id": WAREHOUSE_ID, "pattern": "%bench-description%"},
            ).scalars()
        )


def add_explain_probe_rows(engine: object) -> None:
    rows = []
    for index in range(EXPLAIN_PROBE_EXTRA_ITEMS):
        row: dict[str, object] = {
            "id": stable_id("explain-probe-item", index),
            "warehouse_id": WAREHOUSE_ID,
            "box_id": stable_id("box", index % 40),
            "name": f"Objeto adicional de inventario {index:05d}",
            "description": None,
            "photo_url": None,
            "physical_location": None,
            "tags": [],
            "aliases": [],
            "version": 1,
            "deleted_at": None,
            "created_at": BASE_TIME + timedelta(days=1, seconds=index),
            "updated_at": BASE_TIME + timedelta(days=1, seconds=index),
        }
        row["search_document"] = build_projection_for_benchmark(row)
        rows.append(row)

    with engine.begin() as connection:
        connection.execute(insert(Item), rows)


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument(
        "--database-url",
        required=True,
        help="Disposable local PostgreSQL URL for a database named search_bench.",
    )
    parser.add_argument("--iterations", type=int, default=30)
    parser.add_argument("--warmup", type=int, default=5)
    parser.add_argument("--output", type=Path)
    args = parser.parse_args()
    validate_database_url(args.database_url)

    schema = f"search_bench_{uuid.uuid4().hex}"
    admin_engine = create_engine(args.database_url, pool_pre_ping=True)
    engine = None
    try:
        with admin_engine.begin() as connection:
            connection.exec_driver_sql(f'CREATE SCHEMA "{schema}"')
            connection.exec_driver_sql(f'CREATE EXTENSION IF NOT EXISTS pg_trgm WITH SCHEMA "{schema}"')
        engine = create_engine(
            args.database_url,
            connect_args={"options": f"-csearch_path={schema},public"},
            pool_pre_ping=True,
        )
        Base.metadata.create_all(engine)
        with engine.begin() as connection:
            connection.exec_driver_sql(
                "CREATE INDEX ix_items_search_document_trgm "
                "ON items USING gin (search_document gin_trgm_ops)"
            )
            connection.exec_driver_sql(
                "CREATE INDEX ix_items_name_lower_trgm "
                "ON items USING gin (lower(name) gin_trgm_ops)"
            )
            connection.exec_driver_sql(
                "CREATE INDEX ix_items_warehouse_search_document_null "
                "ON items (warehouse_id) WHERE search_document IS NULL"
            )
        user, path_box_id = create_fixture(engine)
        with make_client(engine, user) as client:
            cases = run_benchmark(client, args.iterations, args.warmup)
        explain_10k = explain_selective_search(engine)
        add_explain_probe_rows(engine)
        explain_20k = explain_selective_search(engine)
        with engine.connect() as connection:
            postgres_version = connection.scalar(text("SELECT version()"))

        report = {
            "generated_at": datetime.now(UTC).isoformat(),
            "postgres_version": postgres_version,
            "dataset": {
                "active_items": ITEM_COUNT,
                "boxes": 42,
                "warehouse_id": WAREHOUSE_ID,
                "path_match_box_id": path_box_id,
            },
            "warmup_requests_per_query": args.warmup,
            "handler": "FastAPI TestClient GET /api/warehouses/{warehouse_id}/items",
            "explain_10k_selective_description": explain_10k,
            "explain_20k_selective_description": explain_20k,
            "explain_probe_active_items": ITEM_COUNT + EXPLAIN_PROBE_EXTRA_ITEMS,
            "cases": cases,
        }
        serialized = json.dumps(report, ensure_ascii=False, indent=2) + "\n"
        if args.output:
            args.output.parent.mkdir(parents=True, exist_ok=True)
            args.output.write_text(serialized, encoding="utf-8")
        print(serialized, end="")
    finally:
        if engine is not None:
            engine.dispose()
        with admin_engine.begin() as connection:
            connection.exec_driver_sql(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE')
        admin_engine.dispose()


if __name__ == "__main__":
    main()
