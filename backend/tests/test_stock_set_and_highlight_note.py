"""Absolute stock commands and the highlighted item note contract."""

import uuid

from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.db.session import engine
from app.models.activity_event import ActivityEvent
from app.models.change_log import ChangeLog
from app.models.stock_movement import StockMovement
from app.models.stock_set_command import StockSetCommand


def signup_and_login(client, email: str):
    client.post(
        "/api/auth/signup",
        json={"email": email, "password": "password123", "display_name": email.split("@")[0]},
    )
    login = client.post("/api/auth/login", json={"email": email, "password": "password123"})
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def create_warehouse_and_box(client, headers, *, kind="normal"):
    warehouse = client.post("/api/warehouses", json={"name": "Stock test"}, headers=headers).json()
    box = client.post(
        f"/api/warehouses/{warehouse['id']}/boxes",
        json={"name": "Storage", "kind": kind},
        headers=headers,
    ).json()
    return warehouse["id"], box["id"]


def create_item(client, headers, warehouse_id, box_id, name="Hammer", **fields):
    response = client.post(
        f"/api/warehouses/{warehouse_id}/items",
        json={"box_id": box_id, "name": name, **fields},
        headers=headers,
    )
    assert response.status_code == 201
    return response.json()


def test_highlight_note_normalizes_validates_and_preserves_when_old_client_omits_it(client):
    headers = signup_and_login(client, "highlight-note-contract@example.test")
    warehouse_id, box_id = create_warehouse_and_box(client, headers)
    item = create_item(client, headers, warehouse_id, box_id, highlight_note="  Cajón azul  ")
    item_id = item["id"]
    assert item["highlight_note"] == "Cajón azul"

    old_client_update = client.patch(
        f"/api/warehouses/{warehouse_id}/items/{item_id}",
        json={"name": "Hammer updated"},
        headers=headers,
    )
    assert old_client_update.status_code == 200
    assert old_client_update.json()["highlight_note"] == "Cajón azul"

    for invalid_note in ("shelf\nsecond line", "x" * 41, 42):
        invalid = client.patch(
            f"/api/warehouses/{warehouse_id}/items/{item_id}",
            json={"highlight_note": invalid_note},
            headers=headers,
        )
        assert invalid.status_code == 422

    cleared = client.patch(
        f"/api/warehouses/{warehouse_id}/items/{item_id}",
        json={"highlight_note": "   "},
        headers=headers,
    )
    assert cleared.status_code == 200
    assert cleared.json()["highlight_note"] is None


def test_stock_set_persists_zero_delta_idempotency_without_stock_events(client):
    headers = signup_and_login(client, "stock-set-idempotency@example.test")
    warehouse_id, box_id = create_warehouse_and_box(client, headers)
    item = create_item(client, headers, warehouse_id, box_id)
    item_id = item["id"]
    url = f"/api/warehouses/{warehouse_id}/items/{item_id}/stock/set"
    with Session(engine) as db:
        before_movements = db.scalar(
            select(func.count()).select_from(StockMovement).where(StockMovement.item_id == item_id)
        )
        before_changes = db.scalar(
            select(func.count())
            .select_from(ChangeLog)
            .where(ChangeLog.warehouse_id == warehouse_id, ChangeLog.entity_type == "stock", ChangeLog.entity_id == item_id)
        )
        before_activity = db.scalar(
            select(func.count())
            .select_from(ActivityEvent)
            .where(ActivityEvent.warehouse_id == warehouse_id, ActivityEvent.event_type == "stock.adjusted", ActivityEvent.entity_id == item_id)
        )

    unchanged = client.post(
        url,
        json={"target_stock": 1, "expected_stock": 1, "command_id": "zero-delta-command"},
        headers=headers,
    )
    assert unchanged.status_code == 200
    assert unchanged.json()["stock"] == 1
    with Session(engine) as db:
        assert db.scalar(
            select(func.count()).select_from(StockMovement).where(StockMovement.item_id == item_id)
        ) == before_movements
        assert db.scalar(
            select(func.count())
            .select_from(ChangeLog)
            .where(ChangeLog.warehouse_id == warehouse_id, ChangeLog.entity_type == "stock", ChangeLog.entity_id == item_id)
        ) == before_changes
        assert db.scalar(
            select(func.count())
            .select_from(ActivityEvent)
            .where(ActivityEvent.warehouse_id == warehouse_id, ActivityEvent.event_type == "stock.adjusted", ActivityEvent.entity_id == item_id)
        ) == before_activity
        command = db.scalar(
            select(StockSetCommand).where(
                StockSetCommand.item_id == item_id,
                StockSetCommand.command_id == "zero-delta-command",
            )
        )
        assert command is not None
        assert (command.expected_stock, command.target_stock) == (1, 1)

    reused_as_delta = client.post(
        f"/api/warehouses/{warehouse_id}/items/{item_id}/stock/adjust",
        json={"delta": 1, "command_id": "zero-delta-command"},
        headers=headers,
    )
    assert reused_as_delta.status_code == 409

    increased = client.post(
        f"/api/warehouses/{warehouse_id}/items/{item_id}/stock/adjust",
        json={"delta": 1, "command_id": "later-adjust-command"},
        headers=headers,
    )
    assert increased.json()["stock"] == 2
    retry = client.post(
        url,
        json={"target_stock": 1, "expected_stock": 1, "command_id": "zero-delta-command"},
        headers=headers,
    )
    assert retry.status_code == 200
    assert retry.json()["stock"] == 2
    with Session(engine) as db:
        assert db.scalar(
            select(func.count()).select_from(StockMovement).where(StockMovement.item_id == item_id)
        ) == before_movements + 1
        assert db.scalar(
            select(func.count())
            .select_from(ChangeLog)
            .where(ChangeLog.warehouse_id == warehouse_id, ChangeLog.entity_type == "stock", ChangeLog.entity_id == item_id)
        ) == before_changes + 1
        assert db.scalar(
            select(func.count())
            .select_from(ActivityEvent)
            .where(ActivityEvent.warehouse_id == warehouse_id, ActivityEvent.event_type == "stock.adjusted", ActivityEvent.entity_id == item_id)
        ) == before_activity + 1

    conflict = client.post(
        url,
        json={"target_stock": 300, "expected_stock": 1, "command_id": "stock-conflict-command"},
        headers=headers,
    )
    assert conflict.status_code == 409
    assert conflict.json()["detail"]["current_stock"] == 2

    reused_command = client.post(
        url,
        json={"target_stock": 3, "expected_stock": 1, "command_id": "zero-delta-command"},
        headers=headers,
    )
    assert reused_command.status_code == 409

    out_of_range = client.post(
        url,
        json={"target_stock": 10000, "expected_stock": 2, "command_id": "stock-range-command"},
        headers=headers,
    )
    assert out_of_range.status_code == 422


def test_stock_set_rejects_medication_and_applies_to_three_hundred(client):
    headers = signup_and_login(client, "stock-set-range@example.test")
    warehouse_id, box_id = create_warehouse_and_box(client, headers)
    item = create_item(client, headers, warehouse_id, box_id)
    set_response = client.post(
        f"/api/warehouses/{warehouse_id}/items/{item['id']}/stock/set",
        json={"target_stock": 300, "expected_stock": 1, "command_id": "set-three-hundred"},
        headers=headers,
    )
    assert set_response.status_code == 200
    assert set_response.json()["stock"] == 300
    zero_response = client.post(
        f"/api/warehouses/{warehouse_id}/items/{item['id']}/stock/set",
        json={"target_stock": 0, "expected_stock": 300, "command_id": "set-zero-stock"},
        headers=headers,
    )
    assert zero_response.status_code == 200
    assert zero_response.json()["stock"] == 0
    negative_response = client.post(
        f"/api/warehouses/{warehouse_id}/items/{item['id']}/stock/set",
        json={"target_stock": -1, "expected_stock": 0, "command_id": "negative-stock"},
        headers=headers,
    )
    assert negative_response.status_code == 422

    medication_warehouse_id, medication_box_id = create_warehouse_and_box(
        client,
        headers,
        kind="medication",
    )
    medication = create_item(
        client,
        headers,
        medication_warehouse_id,
        medication_box_id,
        "Tablets",
        medication_box={
            "expiry_month": 12,
            "expiry_year": 2028,
            "content_level": "mucho",
            "command_id": f"med-{uuid.uuid4().hex[:12]}",
        },
    )
    rejected = client.post(
        f"/api/warehouses/{medication_warehouse_id}/items/{medication['id']}/stock/set",
        json={"target_stock": 2, "expected_stock": 1, "command_id": "med-stock-command"},
        headers=headers,
    )
    assert rejected.status_code == 400


def test_stock_set_sync_conflict_can_keep_either_side_and_lost_response_retry_is_idempotent(client):
    headers = signup_and_login(client, "stock-set-sync@example.test")
    warehouse_id, box_id = create_warehouse_and_box(client, headers)
    item = create_item(client, headers, warehouse_id, box_id)

    direct_command_id = "direct-noop-command"
    direct = client.post(
        f"/api/warehouses/{warehouse_id}/items/{item['id']}/stock/set",
        json={"target_stock": 1, "expected_stock": 1, "command_id": direct_command_id},
        headers=headers,
    )
    assert direct.status_code == 200
    client.post(
        f"/api/warehouses/{warehouse_id}/items/{item['id']}/stock/adjust",
        json={"delta": 1, "command_id": "sync-later-adjust"},
        headers=headers,
    )
    retry = client.post(
        "/api/sync/push",
        json={
            "warehouse_id": warehouse_id,
            "device_id": "stock-device",
            "commands": [
                {
                    "command_id": direct_command_id,
                    "type": "stock.set",
                    "entity_id": item["id"],
                    "payload": {"target_stock": 1, "expected_stock": 1},
                }
            ],
        },
        headers=headers,
    )
    assert retry.status_code == 200
    assert retry.json()["applied_command_ids"] == [direct_command_id]
    assert retry.json()["conflicts"] == []

    with Session(engine) as db:
        before_noop_changes = db.scalar(
            select(func.count())
            .select_from(ChangeLog)
            .where(ChangeLog.warehouse_id == warehouse_id, ChangeLog.entity_type == "stock", ChangeLog.entity_id == item["id"])
        )
        before_noop_activity = db.scalar(
            select(func.count())
            .select_from(ActivityEvent)
            .where(ActivityEvent.warehouse_id == warehouse_id, ActivityEvent.event_type == "stock.adjusted", ActivityEvent.entity_id == item["id"])
        )
    sync_noop_id = "sync-noop-command"
    sync_noop = client.post(
        "/api/sync/push",
        json={
            "warehouse_id": warehouse_id,
            "device_id": "stock-device",
            "commands": [
                {
                    "command_id": sync_noop_id,
                    "type": "stock.set",
                    "entity_id": item["id"],
                    "payload": {"target_stock": 2, "expected_stock": 2},
                }
            ],
        },
        headers=headers,
    )
    assert sync_noop.status_code == 200
    assert sync_noop.json()["applied_command_ids"] == [sync_noop_id]
    with Session(engine) as db:
        assert db.scalar(
            select(StockSetCommand).where(
                StockSetCommand.item_id == item["id"],
                StockSetCommand.command_id == sync_noop_id,
            )
        ) is not None
        assert db.scalar(
            select(func.count())
            .select_from(StockMovement)
            .where(StockMovement.item_id == item["id"], StockMovement.command_id == sync_noop_id)
        ) == 0
        assert db.scalar(
            select(func.count())
            .select_from(ChangeLog)
            .where(ChangeLog.warehouse_id == warehouse_id, ChangeLog.entity_type == "stock", ChangeLog.entity_id == item["id"])
        ) == before_noop_changes
        assert db.scalar(
            select(func.count())
            .select_from(ActivityEvent)
            .where(ActivityEvent.warehouse_id == warehouse_id, ActivityEvent.event_type == "stock.adjusted", ActivityEvent.entity_id == item["id"])
        ) == before_noop_activity

    conflict_response = client.post(
        "/api/sync/push",
        json={
            "warehouse_id": warehouse_id,
            "device_id": "stock-device",
            "commands": [
                {
                    "command_id": "stock-keep-server",
                    "type": "stock.set",
                    "entity_id": item["id"],
                    "payload": {"target_stock": 9, "expected_stock": 1},
                }
            ],
        },
        headers=headers,
    )
    assert conflict_response.status_code == 200
    conflict = conflict_response.json()["conflicts"][0]
    assert conflict["entity_type"] == "stock"
    kept_server = client.post(
        "/api/sync/resolve",
        json={"warehouse_id": warehouse_id, "conflict_id": conflict["id"], "resolution": "keep_server"},
        headers=headers,
    )
    assert kept_server.status_code == 200
    assert client.get(f"/api/warehouses/{warehouse_id}/items/{item['id']}", headers=headers).json()["stock"] == 2

    keep_client_conflict = client.post(
        "/api/sync/push",
        json={
            "warehouse_id": warehouse_id,
            "device_id": "stock-device",
            "commands": [
                {
                    "command_id": "stock-keep-client",
                    "type": "stock.set",
                    "entity_id": item["id"],
                    "payload": {"target_stock": 8, "expected_stock": 1},
                }
            ],
        },
        headers=headers,
    )
    conflict_id = keep_client_conflict.json()["conflicts"][0]["id"]
    kept_client = client.post(
        "/api/sync/resolve",
        json={"warehouse_id": warehouse_id, "conflict_id": conflict_id, "resolution": "keep_client"},
        headers=headers,
    )
    assert kept_client.status_code == 200
    assert client.get(f"/api/warehouses/{warehouse_id}/items/{item['id']}", headers=headers).json()["stock"] == 8
    with Session(engine) as db:
        keep_client_activity = db.scalars(
            select(ActivityEvent)
            .where(
                ActivityEvent.warehouse_id == warehouse_id,
                ActivityEvent.event_type == "stock.adjusted",
                ActivityEvent.entity_id == item["id"],
            )
            .order_by(ActivityEvent.created_at.desc())
        ).first()
        assert keep_client_activity is not None
        assert keep_client_activity.metadata_json["stock_after"] == 8
