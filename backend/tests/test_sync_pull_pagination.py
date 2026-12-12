from datetime import UTC, datetime

import pytest
from sqlalchemy.orm import Session

from app.db.session import engine
from app.models.change_log import ChangeLog
from test_warehouse_roles import create_warehouse, invite_and_accept, signup_and_login


def add_changes(warehouse_id: str, count: int) -> list[int]:
    with Session(engine) as db:
        rows = [
            ChangeLog(
                warehouse_id=warehouse_id,
                entity_type="item",
                entity_id=None,
                action="update",
                entity_version=None,
                payload_json={"index": index},
                created_at=datetime(2026, 1, 1, tzinfo=UTC),
            )
            for index in range(count)
        ]
        db.add_all(rows)
        db.commit()
        return [row.seq for row in rows]


def pull(client, headers, warehouse_id, since_seq=0):
    response = client.get(
        "/api/sync/pull",
        headers=headers,
        params={"warehouse_id": warehouse_id, "since_seq": since_seq},
    )
    assert response.status_code == 200
    return response.json()


@pytest.mark.parametrize("count", [0, 7, 500, 501, 1001])
def test_pull_pages_have_safe_cursor_and_stable_order(client, count):
    owner = signup_and_login(client, f"pull-pages-{count}@example.com")
    warehouse_id = create_warehouse(client, owner)["id"]
    cursor = pull(client, owner, warehouse_id)["last_seq"]
    expected = add_changes(warehouse_id, count)

    received = []
    page_sizes = []
    while True:
        page = pull(client, owner, warehouse_id, cursor)
        seqs = [row["seq"] for row in page["changes"]]
        assert all(row["warehouse_id"] == warehouse_id for row in page["changes"])
        assert len({row["created_at"] for row in page["changes"]}) <= 1
        assert page["last_seq"] == (seqs[-1] if seqs else cursor)
        received.extend(seqs)
        page_sizes.append(len(seqs))
        cursor = page["last_seq"]
        if not page["has_more"]:
            break

    assert received == expected
    expected_sizes = [500] * (count // 500) + ([count % 500] if count % 500 else [])
    assert page_sizes == (expected_sizes or [0])
    assert pull(client, owner, warehouse_id, cursor) == {
        "changes": [], "conflicts": [], "last_seq": cursor, "has_more": False
    }


def test_pull_resumes_after_concurrent_insert_and_preserves_empty_cursor(client):
    owner = signup_and_login(client, "pull-concurrent@example.com")
    warehouse_id = create_warehouse(client, owner)["id"]
    initial_cursor = pull(client, owner, warehouse_id)["last_seq"]
    first_ids = add_changes(warehouse_id, 501)

    first = pull(client, owner, warehouse_id, initial_cursor)
    assert [row["seq"] for row in first["changes"]] == first_ids[:500]
    assert first["has_more"] is True
    later_ids = add_changes(warehouse_id, 2)
    second = pull(client, owner, warehouse_id, first["last_seq"])
    assert [row["seq"] for row in second["changes"]] == first_ids[500:] + later_ids
    assert second["has_more"] is False
    assert pull(client, owner, warehouse_id, second["last_seq"])["last_seq"] == later_ids[-1]
    negative_cursor = pull(client, owner, warehouse_id, -1)
    assert negative_cursor["last_seq"] == negative_cursor["changes"][-1]["seq"]


def test_pull_pages_enforce_warehouse_isolation_and_admin_role(client):
    owner = signup_and_login(client, "pull-owner@example.com")
    contributor = signup_and_login(client, "pull-contributor@example.com")
    outsider = signup_and_login(client, "pull-outsider@example.com")
    first = create_warehouse(client, owner)["id"]
    second = create_warehouse(client, outsider)["id"]
    invite_and_accept(client, first, owner, contributor, "pull-contributor@example.com")
    initial_cursor = pull(client, owner, first)["last_seq"]
    first_ids = add_changes(first, 501)
    add_changes(second, 3)

    first_page = pull(client, owner, first, initial_cursor)
    second_page = pull(client, owner, first, first_page["last_seq"])
    assert [row["seq"] for row in first_page["changes"] + second_page["changes"]] == first_ids
    for headers in (contributor, outsider):
        response = client.get("/api/sync/pull", headers=headers, params={"warehouse_id": first, "since_seq": 0})
        assert response.status_code == 403
        assert "changes" not in response.json()
