"""Benchmark the suggestion engine against 5,000 rows loaded from PostgreSQL.

Run from ``backend`` with ``TEST_POSTGRES_URL`` set to a test PostgreSQL URL:
``python -m scripts.benchmark_reorganization_suggestions``.
Only temporary tables are created; they are scoped to this connection.
"""

import argparse
import json
import os
import statistics
import string
import time
from dataclasses import dataclass

from sqlalchemy import create_engine, text

from app.services.reorganization_suggestions import build_affinity_suggestions

ITEM_COUNT = 5_000
BOX_COUNT = 250
DEFAULT_RUNS = 20
DEFAULT_WARMUPS = 3


@dataclass(frozen=True)
class BenchmarkItem:
    id: str
    name: str
    box_id: str
    description: str | None
    aliases: list[str]
    tags: list[str]


def _alpha_code(value: int) -> str:
    letters = string.ascii_lowercase
    result = ""
    while True:
        value, remainder = divmod(value, len(letters))
        result = letters[remainder] + result
        if value == 0:
            return result
        value -= 1


def _seed_tables(connection) -> dict[str, str]:
    connection.execute(
        text(
            "CREATE TEMP TABLE benchmark_boxes "
            "(id TEXT PRIMARY KEY, physical_location TEXT) ON COMMIT PRESERVE ROWS"
        )
    )
    connection.execute(
        text(
            "CREATE TEMP TABLE benchmark_items "
            "(id TEXT PRIMARY KEY, box_id TEXT NOT NULL, name TEXT NOT NULL, "
            "description TEXT, aliases TEXT NOT NULL, tags TEXT NOT NULL) "
            "ON COMMIT PRESERVE ROWS"
        )
    )
    box_rows = [
        {"id": f"box-{index:03}", "physical_location": f"estante {index % 10}"}
        for index in range(BOX_COUNT)
    ]
    item_rows = []
    for pair_index in range(ITEM_COUNT // 2):
        relationship_token = f"relacion{_alpha_code(pair_index)}"
        for side in range(2):
            item_index = pair_index * 2 + side
            item_rows.append(
                {
                    "id": f"item-{item_index:05}",
                    "box_id": f"box-{pair_index % BOX_COUNT:03}",
                    "name": f"Artículo {item_index:05}",
                    "description": None,
                    "aliases": "[]",
                    "tags": json.dumps([relationship_token]),
                }
            )
    connection.execute(
        text("INSERT INTO benchmark_boxes (id, physical_location) VALUES (:id, :physical_location)"),
        box_rows,
    )
    connection.execute(
        text(
            "INSERT INTO benchmark_items (id, box_id, name, description, aliases, tags) "
            "VALUES (:id, :box_id, :name, :description, :aliases, :tags)"
        ),
        item_rows,
    )
    connection.commit()
    return {row["id"]: row["physical_location"] for row in box_rows}


def _read_items(connection) -> list[BenchmarkItem]:
    rows = connection.execute(
        text(
            "SELECT id, box_id, name, description, aliases, tags "
            "FROM benchmark_items ORDER BY id"
        )
    ).mappings()
    return [
        BenchmarkItem(
            id=row["id"],
            name=row["name"],
            box_id=row["box_id"],
            description=row["description"],
            aliases=json.loads(row["aliases"]),
            tags=json.loads(row["tags"]),
        )
        for row in rows
    ]


def run_benchmark(*, runs: int = DEFAULT_RUNS, warmups: int = DEFAULT_WARMUPS) -> dict[str, float | int]:
    if runs < 2 or warmups < 0:
        raise ValueError("runs must be at least 2 and warmups cannot be negative")
    database_url = os.environ.get("TEST_POSTGRES_URL")
    if not database_url:
        raise RuntimeError("Set TEST_POSTGRES_URL to a test PostgreSQL database")

    engine = create_engine(database_url, pool_pre_ping=True)
    if engine.dialect.name != "postgresql":
        engine.dispose()
        raise RuntimeError("TEST_POSTGRES_URL must use PostgreSQL")

    try:
        with engine.connect() as connection:
            box_locations = _seed_tables(connection)
            loaded_items = _read_items(connection)
            if len(loaded_items) != ITEM_COUNT:
                raise RuntimeError(f"Expected {ITEM_COUNT} PostgreSQL items, got {len(loaded_items)}")

            def measure() -> float:
                start = time.perf_counter()
                items = _read_items(connection)
                suggestions = build_affinity_suggestions(items, box_locations)
                if len(suggestions) != 10:
                    raise RuntimeError(f"Expected 10 suggestions, got {len(suggestions)}")
                return time.perf_counter() - start

            for _ in range(warmups):
                measure()
            samples = [measure() for _ in range(runs)]
            ordered = sorted(samples)
            percentile_95 = statistics.quantiles(ordered, n=20, method="inclusive")[18]
            return {
                "items": len(loaded_items),
                "runs": runs,
                "warmups": warmups,
                "median_seconds": statistics.median(samples),
                "p95_seconds": percentile_95,
                "max_seconds": max(samples),
            }
    finally:
        engine.dispose()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--runs", type=int, default=DEFAULT_RUNS)
    parser.add_argument("--warmups", type=int, default=DEFAULT_WARMUPS)
    arguments = parser.parse_args()
    result = run_benchmark(runs=arguments.runs, warmups=arguments.warmups)
    print(json.dumps(result, indent=2, sort_keys=True))
    if result["p95_seconds"] >= 2:
        raise SystemExit("The reorganization suggestions benchmark exceeded the 2 second p95 target")
