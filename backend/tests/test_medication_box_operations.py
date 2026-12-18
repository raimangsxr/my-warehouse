from uuid import uuid4

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_warehouse_roles import create_warehouse, invite_and_accept, signup_and_login

from app.db.session import engine
from app.models.activity_event import ActivityEvent
from app.models.box import Box
from app.models.change_log import ChangeLog
from app.models.item import Item
from app.models.medication_box import MedicationBox
from app.models.stock_movement import StockMovement
from app.models.user import User
from app.models.warehouse import Warehouse


def create_medication_item(warehouse_id: str) -> str:
    with Session(engine) as db:
        warehouse = db.get(Warehouse, warehouse_id)
        assert warehouse is not None
        user = db.get(User, warehouse.created_by)
        assert user is not None
        box = Box(
            warehouse_id=warehouse_id,
            name="Botiquín",
            kind="medication",
            qr_token=str(uuid4()),
            short_code=f"M{uuid4().hex[:5].upper()}",
        )
        db.add(box)
        db.flush()
        item = Item(warehouse_id=warehouse_id, box_id=box.id, name="Analgésico")
        db.add(item)
        db.flush()
        medication_box = MedicationBox(
            warehouse_id=warehouse_id,
            item_id=item.id,
            expiry_month=12,
            expiry_year=2027,
            content_level="mucho",
            create_command_id=f"seed-create:{item.id}",
            created_by=user.id,
        )
        db.add(medication_box)
        db.add(
            StockMovement(
                warehouse_id=warehouse_id,
                item_id=item.id,
                delta=1,
                command_id=f"seed-stock:{item.id}",
                note="seed initial physical box",
            )
        )
        db.commit()
        return item.id


def item_counts(item_id: str) -> tuple[int, int]:
    with Session(engine) as db:
        stock = int(
            db.scalar(
                select(func.coalesce(func.sum(StockMovement.delta), 0)).where(
                    StockMovement.item_id == item_id
                )
            )
            or 0
        )
        available = int(
            db.scalar(
                select(func.count(MedicationBox.id)).where(
                    MedicationBox.item_id == item_id,
                    MedicationBox.removed_at.is_(None),
                )
            )
            or 0
        )
        return stock, available


def operation_counts(warehouse_id: str, item_id: str) -> tuple[int, int, int, int]:
    with Session(engine) as db:
        movements = int(
            db.scalar(select(func.count(StockMovement.id)).where(StockMovement.item_id == item_id)) or 0
        )
        boxes = int(
            db.scalar(
                select(func.count(MedicationBox.id)).where(
                    MedicationBox.item_id == item_id,
                    MedicationBox.removed_at.is_(None),
                )
            )
            or 0
        )
        change_rows = int(
            db.scalar(select(func.count(ChangeLog.seq)).where(ChangeLog.warehouse_id == warehouse_id)) or 0
        )
        activity_rows = int(
            db.scalar(
                select(func.count(ActivityEvent.id)).where(ActivityEvent.warehouse_id == warehouse_id)
            )
            or 0
        )
        return movements, boxes, change_rows, activity_rows


def test_add_update_remove_and_retry_keep_physical_boxes_equal_to_stock(client):
    headers = signup_and_login(client, f"medication-ops-{uuid4().hex}@example.com")
    warehouse = create_warehouse(client, headers, "Medication operations")
    warehouse_id = warehouse["id"]
    item_id = create_medication_item(warehouse_id)
    command_id = str(uuid4())
    add_url = f"/api/warehouses/{warehouse_id}/items/{item_id}/medication-boxes"

    added = client.post(
        add_url,
        headers=headers,
        json={"expiry_month": 3, "expiry_year": 2028, "content_level": "poco", "command_id": command_id},
    )
    retried_add = client.post(
        add_url,
        headers=headers,
        json={"expiry_month": 3, "expiry_year": 2028, "content_level": "poco", "command_id": command_id},
    )
    assert added.status_code == retried_add.status_code == 201
    assert added.json()["stock"] == retried_add.json()["stock"] == 2
    assert added.json()["medication_box"]["id"] == retried_add.json()["medication_box"]["id"]
    assert item_counts(item_id) == (2, 2)

    box_id = added.json()["medication_box"]["id"]
    updated = client.patch(
        f"{add_url}/{box_id}", headers=headers, json={"content_level": "mucho"}
    )
    assert updated.status_code == 200
    assert updated.json()["medication_box"]["content_level"] == "mucho"
    assert updated.json()["stock"] == 2
    assert item_counts(item_id) == (2, 2)

    remove_command = str(uuid4())
    remove_url = f"{add_url}/{box_id}/remove"
    removed = client.post(remove_url, headers=headers, json={"command_id": remove_command})
    retried_remove = client.post(remove_url, headers=headers, json={"command_id": remove_command})
    assert removed.status_code == retried_remove.status_code == 200
    assert removed.json()["stock"] == retried_remove.json()["stock"] == 1
    assert removed.json()["medication_box"]["removed_at"] is not None
    assert item_counts(item_id) == (1, 1)

    listed = client.get(add_url, headers=headers)
    assert listed.status_code == 200
    assert len(listed.json()) == 1
    assert all(box["id"] != box_id for box in listed.json())


def test_medication_box_routes_enforce_membership_warehouse_and_box_type(client):
    owner = signup_and_login(client, f"medication-ops-owner-{uuid4().hex}@example.com")
    outsider = signup_and_login(client, f"medication-ops-outsider-{uuid4().hex}@example.com")
    warehouse = create_warehouse(client, owner, "Normal box operations")
    second_warehouse = create_warehouse(client, owner, "Second warehouse")
    normal_box = client.post(
        f"/api/warehouses/{warehouse['id']}/boxes", headers=owner, json={"name": "Normal"}
    ).json()
    item = client.post(
        f"/api/warehouses/{warehouse['id']}/items",
        headers=owner,
        json={"box_id": normal_box["id"], "name": "Artículo normal"},
    ).json()
    url = f"/api/warehouses/{warehouse['id']}/items/{item['id']}/medication-boxes"
    payload = {
        "expiry_month": 3,
        "expiry_year": 2028,
        "content_level": "mucho",
        "command_id": str(uuid4()),
    }

    assert client.post(url, headers=outsider, json=payload).status_code == 403
    assert client.post(url, headers=owner, json=payload).status_code == 400
    assert client.get(
        f"/api/warehouses/{second_warehouse['id']}/items/{item['id']}/medication-boxes",
        headers=owner,
    ).status_code == 404
    assert client.get(
        f"/api/warehouses/{warehouse['id']}/items/{item['id']}", headers=owner
    ).json()["stock"] == 1
    assert item_counts(item["id"]) == (1, 0)


def test_record_failure_rolls_back_medication_box_and_stock(client, monkeypatch):
    from app.api.v1.endpoints import medication_boxes

    headers = signup_and_login(client, f"medication-ops-rollback-{uuid4().hex}@example.com")
    warehouse = create_warehouse(client, headers, "Medication rollback")
    item_id = create_medication_item(warehouse["id"])
    before = item_counts(item_id)
    command_id = str(uuid4())

    original = medication_boxes.create_medication_box_records

    def fail_after_recording(db, **kwargs):
        original(db, **kwargs)
        db.flush()
        raise RuntimeError("injected record failure")

    monkeypatch.setattr(medication_boxes, "create_medication_box_records", fail_after_recording)
    with pytest.raises(RuntimeError, match="injected record failure"):
        client.post(
            f"/api/warehouses/{warehouse['id']}/items/{item_id}/medication-boxes",
            headers=headers,
            json={"expiry_month": 4, "expiry_year": 2028, "content_level": "poco", "command_id": command_id},
        )

    assert item_counts(item_id) == before
    monkeypatch.setattr(medication_boxes, "create_medication_box_records", original)
    retried = client.post(
        f"/api/warehouses/{warehouse['id']}/items/{item_id}/medication-boxes",
        headers=headers,
        json={"expiry_month": 4, "expiry_year": 2028, "content_level": "poco", "command_id": command_id},
    )
    assert retried.status_code == 201
    assert item_counts(item_id) == (2, 2)


def test_medication_item_creation_requires_a_valid_initial_physical_box(client):
    headers = signup_and_login(client, f"medication-create-{uuid4().hex}@example.com")
    warehouse = create_warehouse(client, headers, "Medication item creation")
    shelf = client.post(
        f"/api/warehouses/{warehouse['id']}/boxes",
        headers=headers,
        json={"name": "Botiquín", "kind": "medication"},
    )
    assert shelf.status_code == 201
    create_url = f"/api/warehouses/{warehouse['id']}/items"
    base_payload = {"box_id": shelf.json()["id"], "name": "Antihistamínico"}

    missing = client.post(create_url, headers=headers, json=base_payload)
    assert missing.status_code == 400

    invalid_initial_boxes = [
        {"expiry_month": 0, "expiry_year": 2027, "content_level": "mucho", "command_id": str(uuid4())},
        {"expiry_month": 13, "expiry_year": 2027, "content_level": "mucho", "command_id": str(uuid4())},
        {"expiry_month": 3, "expiry_year": 0, "content_level": "mucho", "command_id": str(uuid4())},
        {"expiry_month": 3, "expiry_year": 2027, "content_level": "medio", "command_id": str(uuid4())},
        {"expiry_year": 2027, "content_level": "mucho", "command_id": str(uuid4())},
    ]
    for medication_box in invalid_initial_boxes:
        rejected = client.post(
            create_url,
            headers=headers,
            json={**base_payload, "medication_box": medication_box},
        )
        assert rejected.status_code == 422

    assert client.get(create_url, headers=headers).json() == []
    with Session(engine) as db:
        stock_rows = db.scalar(select(func.count(StockMovement.id)))
    assert stock_rows == 0

    created = client.post(
        create_url,
        headers=headers,
        json={
            **base_payload,
            "medication_box": {
                "expiry_month": 2,
                "expiry_year": 2020,
                "content_level": "mucho",
                "command_id": str(uuid4()),
            },
        },
    )
    assert created.status_code == 201
    assert created.json()["stock"] == 1
    assert created.json()["box_kind"] == "medication"
    assert created.json()["next_expiry"] == "02/2020"


def test_medication_item_expiry_is_nearest_and_clears_after_last_box_is_removed(client):
    headers = signup_and_login(client, f"medication-expiry-{uuid4().hex}@example.com")
    warehouse = create_warehouse(client, headers, "Medication expiry")
    shelf = client.post(
        f"/api/warehouses/{warehouse['id']}/boxes",
        headers=headers,
        json={"name": "Botiquín", "kind": "medication"},
    ).json()
    created = client.post(
        f"/api/warehouses/{warehouse['id']}/items",
        headers=headers,
        json={
            "box_id": shelf["id"],
            "name": "Antiséptico",
            "medication_box": {
                "expiry_month": 9,
                "expiry_year": 2027,
                "content_level": "mucho",
                "command_id": str(uuid4()),
            },
        },
    )
    assert created.status_code == 201
    item = created.json()
    item_url = f"/api/warehouses/{warehouse['id']}/items/{item['id']}"
    boxes_url = f"{item_url}/medication-boxes"

    for month, year in ((3, 2027), (1, 2028)):
        added = client.post(
            boxes_url,
            headers=headers,
            json={
                "expiry_month": month,
                "expiry_year": year,
                "content_level": "poco",
                "command_id": str(uuid4()),
            },
        )
        assert added.status_code == 201

    listed_item = client.get(item_url, headers=headers).json()
    assert listed_item["stock"] == 3
    assert listed_item["next_expiry"] == "03/2027"

    physical_boxes = client.get(boxes_url, headers=headers).json()
    first = next(box for box in physical_boxes if box["expiry_month"] == 9)
    removed = client.post(
        f"{boxes_url}/{first['id']}/remove",
        headers=headers,
        json={"command_id": str(uuid4())},
    )
    assert removed.status_code == 200
    after_last_expired_box = client.get(item_url, headers=headers).json()
    assert after_last_expired_box["stock"] == 2
    assert after_last_expired_box["next_expiry"] == "03/2027"

    for medication_box in client.get(boxes_url, headers=headers).json():
        removed = client.post(
            f"{boxes_url}/{medication_box['id']}/remove",
            headers=headers,
            json={"command_id": str(uuid4())},
        )
        assert removed.status_code == 200

    final_item = client.get(item_url, headers=headers)
    assert final_item.status_code == 200
    assert final_item.json()["stock"] == 0
    assert final_item.json()["next_expiry"] is None
    items_url = f"/api/warehouses/{warehouse['id']}/items"
    assert item["id"] in {row["id"] for row in client.get(items_url, headers=headers).json()}
    assert item_counts(item["id"]) == (0, 0)


def test_medication_rejects_simple_stock_adjustments_and_cross_kind_moves(client):
    headers = signup_and_login(client, f"medication-moves-{uuid4().hex}@example.com")
    warehouse = create_warehouse(client, headers, "Medication move restrictions")
    warehouse_id = warehouse["id"]

    def create_box(name: str, kind: str) -> dict:
        response = client.post(
            f"/api/warehouses/{warehouse_id}/boxes",
            headers=headers,
            json={"name": name, "kind": kind},
        )
        assert response.status_code == 201
        return response.json()

    normal_a = create_box("Normal A", "normal")
    normal_b = create_box("Normal B", "normal")
    medication_a = create_box("Medicamentos A", "medication")
    medication_b = create_box("Medicamentos B", "medication")
    normal_item = client.post(
        f"/api/warehouses/{warehouse_id}/items",
        headers=headers,
        json={"box_id": normal_a["id"], "name": "Destornillador"},
    ).json()
    medication_item_response = client.post(
        f"/api/warehouses/{warehouse_id}/items",
        headers=headers,
        json={
            "box_id": medication_a["id"],
            "name": "Analgésico",
            "medication_box": {
                "expiry_month": 8,
                "expiry_year": 2028,
                "content_level": "mucho",
                "command_id": str(uuid4()),
            },
        },
    )
    assert medication_item_response.status_code == 201
    medication_item = medication_item_response.json()
    medication_item_url = (
        f"/api/warehouses/{warehouse_id}/items/{medication_item['id']}"
    )

    before = operation_counts(warehouse_id, medication_item["id"])
    for delta in (1, -1):
        rejected = client.post(
            f"{medication_item_url}/stock/adjust",
            headers=headers,
            json={"delta": delta, "command_id": str(uuid4())},
        )
        assert rejected.status_code == 400
    assert operation_counts(warehouse_id, medication_item["id"]) == before
    assert client.get(medication_item_url, headers=headers).json()["stock"] == 1

    for item_id, destination_id in (
        (normal_item["id"], medication_a["id"]),
        (medication_item["id"], normal_a["id"]),
    ):
        before = operation_counts(warehouse_id, medication_item["id"])
        rejected = client.patch(
            f"/api/warehouses/{warehouse_id}/items/{item_id}",
            headers=headers,
            json={"box_id": destination_id},
        )
        assert rejected.status_code == 400
        assert operation_counts(warehouse_id, medication_item["id"]) == before
    assert client.get(
        f"/api/warehouses/{warehouse_id}/items/{normal_item['id']}", headers=headers
    ).json()["box_id"] == normal_a["id"]
    assert client.get(medication_item_url, headers=headers).json()["box_id"] == medication_a["id"]

    normal_move = client.patch(
        f"/api/warehouses/{warehouse_id}/items/{normal_item['id']}",
        headers=headers,
        json={"box_id": normal_b["id"]},
    )
    medication_move = client.patch(
        medication_item_url, headers=headers, json={"box_id": medication_b["id"]}
    )
    assert normal_move.status_code == medication_move.status_code == 200
    assert normal_move.json()["box_id"] == normal_b["id"]
    assert medication_move.json()["box_id"] == medication_b["id"]
    assert medication_move.json()["stock"] == 1
    assert item_counts(medication_item["id"]) == (1, 1)

    before = operation_counts(warehouse_id, medication_item["id"])
    rejected_batch = client.post(
        f"/api/warehouses/{warehouse_id}/items/batch",
        headers=headers,
        json={
            "item_ids": [normal_item["id"], medication_item["id"]],
            "action": "move",
            "target_box_id": medication_a["id"],
        },
    )
    assert rejected_batch.status_code == 400
    assert operation_counts(warehouse_id, medication_item["id"]) == before
    assert client.get(
        f"/api/warehouses/{warehouse_id}/items/{normal_item['id']}", headers=headers
    ).json()["box_id"] == normal_b["id"]
    assert client.get(medication_item_url, headers=headers).json()["box_id"] == medication_b["id"]

    normal_batch = client.post(
        f"/api/warehouses/{warehouse_id}/items/batch",
        headers=headers,
        json={
            "item_ids": [normal_item["id"]],
            "action": "move",
            "target_box_id": normal_a["id"],
        },
    )
    medication_batch = client.post(
        f"/api/warehouses/{warehouse_id}/items/batch",
        headers=headers,
        json={
            "item_ids": [medication_item["id"]],
            "action": "move",
            "target_box_id": medication_a["id"],
        },
    )
    assert normal_batch.status_code == medication_batch.status_code == 200
    assert client.get(medication_item_url, headers=headers).json()["box_id"] == medication_a["id"]
    assert item_counts(medication_item["id"]) == (1, 1)


def test_medication_box_history_survives_trash_and_restore_until_admin_purge(client):
    owner = signup_and_login(client, f"medication-trash-owner-{uuid4().hex}@example.com")
    warehouse = create_warehouse(client, owner, "Medication trash and restore")
    warehouse_id = warehouse["id"]
    root = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        headers=owner,
        json={"name": "Botiquín", "kind": "medication"},
    ).json()
    shelf = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        headers=owner,
        json={"name": "Estante", "parent_box_id": root["id"], "kind": "medication"},
    ).json()
    created = client.post(
        f"/api/warehouses/{warehouse_id}/items",
        headers=owner,
        json={
            "box_id": shelf["id"],
            "name": "Antibiótico",
            "medication_box": {
                "expiry_month": 6,
                "expiry_year": 2027,
                "content_level": "poco",
                "command_id": str(uuid4()),
            },
        },
    )
    assert created.status_code == 201
    item = created.json()
    item_url = f"/api/warehouses/{warehouse_id}/items/{item['id']}"
    items_url = f"/api/warehouses/{warehouse_id}/items"
    recursive_url = f"/api/warehouses/{warehouse_id}/boxes/{root['id']}/items"
    medication_boxes_url = f"{item_url}/medication-boxes"

    for month in (3, 9):
        added = client.post(
            medication_boxes_url,
            headers=owner,
            json={
                "expiry_month": month,
                "expiry_year": 2028,
                "content_level": "mucho",
                "command_id": str(uuid4()),
            },
        )
        assert added.status_code == 201
    physical_boxes = client.get(medication_boxes_url, headers=owner).json()
    retired = next(box for box in physical_boxes if box["expiry_month"] == 9)
    assert client.post(
        f"{medication_boxes_url}/{retired['id']}/remove",
        headers=owner,
        json={"command_id": str(uuid4())},
    ).status_code == 200

    recursive_before = client.get(recursive_url, headers=owner)
    assert recursive_before.status_code == 200
    assert recursive_before.json()[0]["id"] == item["id"]
    assert recursive_before.json()[0]["stock"] == 2
    assert recursive_before.json()[0]["next_expiry"] == "06/2027"
    searched_before = client.get(items_url, headers=owner, params={"q": "Antibiótico"})
    assert [row["id"] for row in searched_before.json()] == [item["id"]]

    assert client.delete(item_url, headers=owner).status_code == 200
    assert all(row["id"] != item["id"] for row in client.get(items_url, headers=owner).json())
    assert client.get(items_url, headers=owner, params={"q": "Antibiótico"}).json() == []
    assert client.get(recursive_url, headers=owner).json() == []
    assert client.get(medication_boxes_url, headers=owner).status_code == 404
    trashed = client.get(items_url, headers=owner, params={"include_deleted": "true"}).json()
    assert next(row for row in trashed if row["id"] == item["id"])["stock"] == 2
    assert item_counts(item["id"]) == (2, 2)
    with Session(engine) as db:
        physical_history_count = db.scalar(
            select(func.count(MedicationBox.id)).where(MedicationBox.item_id == item["id"])
        )
        retired_history_count = db.scalar(
            select(func.count(MedicationBox.id)).where(
                MedicationBox.item_id == item["id"], MedicationBox.removed_at.is_not(None)
            )
        )
    assert physical_history_count == 3
    assert retired_history_count == 1

    contributor_email = f"medication-trash-member-{uuid4().hex}@example.com"
    contributor = signup_and_login(client, contributor_email)
    invite_and_accept(
        client,
        warehouse_id,
        owner,
        contributor,
        contributor_email,
    )
    purge_url = f"{item_url}/purge"
    assert client.delete(purge_url, headers=contributor).status_code == 403
    assert item_counts(item["id"]) == (2, 2)

    restored = client.post(f"{item_url}/restore", headers=owner)
    assert restored.status_code == 200
    assert restored.json()["stock"] == 2
    assert restored.json()["next_expiry"] == "06/2027"
    assert len(client.get(medication_boxes_url, headers=owner).json()) == 2
    assert [row["id"] for row in client.get(recursive_url, headers=owner).json()] == [item["id"]]
    assert [row["id"] for row in client.get(items_url, headers=owner, params={"q": "Antibiótico"}).json()] == [item["id"]]

    assert client.delete(item_url, headers=owner).status_code == 200
    assert client.delete(purge_url, headers=owner).status_code == 200
    assert client.get(item_url, headers=owner).status_code == 404
    assert client.get(recursive_url, headers=owner).json() == []
    with Session(engine) as db:
        physical_history_count = db.scalar(
            select(func.count(MedicationBox.id)).where(MedicationBox.item_id == item["id"])
        )
        stock_history_count = db.scalar(
            select(func.count(StockMovement.id)).where(StockMovement.item_id == item["id"])
        )
    assert physical_history_count == 0
    assert stock_history_count == 0
