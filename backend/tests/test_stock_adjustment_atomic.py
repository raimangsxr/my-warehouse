from uuid import uuid4

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.v1.endpoints import items
from app.db.session import engine
from app.models.activity_event import ActivityEvent
from app.models.change_log import ChangeLog
from app.models.stock_movement import StockMovement
from test_sync_push_permissions import setup_item
from test_warehouse_roles import create_warehouse, signup_and_login


def counts(item_id, command_id):
    with Session(engine) as db:
        movements = db.scalar(select(func.count()).select_from(StockMovement).where(
            StockMovement.item_id == item_id, StockMovement.command_id == command_id,
        ))
        changes = db.scalar(select(func.count()).select_from(ChangeLog).where(
            ChangeLog.entity_type == "stock", ChangeLog.entity_id == item_id,
            ChangeLog.payload_json["command_id"].as_string() == command_id,
        ))
        activities = db.scalar(select(func.count()).select_from(ActivityEvent).where(
            ActivityEvent.event_type == "stock.adjusted", ActivityEvent.entity_id == item_id,
        ))
    return movements, changes, activities


def adjust(client, headers, warehouse_id, item_id, command_id, delta=1):
    return client.post(
        f"/api/warehouses/{warehouse_id}/items/{item_id}/stock/adjust",
        headers=headers, json={"delta": delta, "command_id": command_id},
    )


def test_adjustment_persists_once_with_sync_and_activity(client):
    owner = signup_and_login(client, "atomic-success@example.com")
    warehouse_id = create_warehouse(client, owner)["id"]
    item_id = setup_item(client, owner, warehouse_id)
    command_id = str(uuid4())
    before_activity = counts(item_id, command_id)[2]

    first = adjust(client, owner, warehouse_id, item_id, command_id)
    retry = adjust(client, owner, warehouse_id, item_id, command_id)

    assert first.status_code == retry.status_code == 200
    assert first.json()["stock"] == retry.json()["stock"] == 2
    assert counts(item_id, command_id) == (1, 1, before_activity + 1)


@pytest.mark.parametrize("failed_service", ["record_activity", "append_change_log"])
def test_later_record_failure_rolls_back_everything(client, monkeypatch, failed_service):
    owner = signup_and_login(client, f"atomic-{failed_service}@example.com")
    warehouse_id = create_warehouse(client, owner)["id"]
    item_id = setup_item(client, owner, warehouse_id)
    command_id = str(uuid4())
    before = counts(item_id, command_id)
    original = getattr(items, failed_service)

    def fail_after_staging(db, **kwargs):
        original(db, **kwargs)
        db.flush()
        raise RuntimeError("injected record failure")

    monkeypatch.setattr(items, failed_service, fail_after_staging)
    with pytest.raises(RuntimeError, match="injected record failure"):
        adjust(client, owner, warehouse_id, item_id, command_id)

    assert counts(item_id, command_id) == before
    assert client.get(
        f"/api/warehouses/{warehouse_id}/items/{item_id}", headers=owner,
    ).json()["stock"] == 1
    monkeypatch.setattr(items, failed_service, original)
    assert adjust(client, owner, warehouse_id, item_id, command_id).status_code == 200
    assert counts(item_id, command_id) == (1, 1, before[2] + 1)


def test_unrelated_integrity_error_is_not_treated_as_retry(client, monkeypatch):
    owner = signup_and_login(client, "atomic-integrity@example.com")
    warehouse_id = create_warehouse(client, owner)["id"]
    item_id = setup_item(client, owner, warehouse_id)
    command_id = str(uuid4())
    before = counts(item_id, command_id)

    def fail_activity(db, **kwargs):
        db.flush()
        raise IntegrityError("unrelated constraint", {}, Exception("injected"))

    monkeypatch.setattr(items, "record_activity", fail_activity)
    with pytest.raises(IntegrityError):
        adjust(client, owner, warehouse_id, item_id, command_id)
    assert counts(item_id, command_id) == before


def test_adjustment_checks_membership_and_item_warehouse(client):
    owner = signup_and_login(client, "atomic-owner@example.com")
    outsider = signup_and_login(client, "atomic-outsider@example.com")
    first = create_warehouse(client, owner)["id"]
    second = create_warehouse(client, outsider)["id"]
    item_id = setup_item(client, owner, first)
    command_id = str(uuid4())

    assert adjust(client, outsider, first, item_id, command_id).status_code == 403
    assert adjust(client, outsider, second, item_id, command_id).status_code == 404
    assert counts(item_id, command_id)[0:2] == (0, 0)
