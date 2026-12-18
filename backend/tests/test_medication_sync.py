from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_warehouse_roles import create_warehouse, signup_and_login

from app.db.session import engine
from app.models.change_log import ChangeLog
from app.models.item import Item
from app.models.medication_box import MedicationBox
from app.models.stock_movement import StockMovement


def create_medication_item(client, headers, warehouse_id: str) -> tuple[dict, str]:
    box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        headers=headers,
        json={"name": "Botiquín", "kind": "medication"},
    )
    assert box.status_code == 201
    item = client.post(
        f"/api/warehouses/{warehouse_id}/items",
        headers=headers,
        json={
            "box_id": box.json()["id"],
            "name": "Antiinflamatorio",
            "medication_box": {
                "expiry_month": 7,
                "expiry_year": 2028,
                "content_level": "mucho",
                "command_id": str(uuid4()),
            },
        },
    )
    assert item.status_code == 201
    return item.json(), box.json()["id"]


def push(client, headers, warehouse_id: str, commands: list[dict]):
    return client.post(
        "/api/sync/push",
        headers=headers,
        json={"warehouse_id": warehouse_id, "device_id": "device-medication", "commands": commands},
    )


def sync_command(kind: str, entity_id: str, payload: dict, *, base_version: int | None = None) -> dict:
    return {
        "command_id": str(uuid4()),
        "type": kind,
        "entity_id": entity_id,
        "base_version": base_version,
        "payload": payload,
    }


def test_sync_push_rejects_simple_medication_commands_without_partial_changes(client):
    headers = signup_and_login(client, f"medication-sync-write-{uuid4().hex}@example.com")
    warehouse_id = create_warehouse(client, headers, "Medication sync writes")["id"]
    medication_item, medication_box_id = create_medication_item(client, headers, warehouse_id)
    normal_box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes", headers=headers, json={"name": "Caja normal"}
    ).json()
    normal_item = client.post(
        f"/api/warehouses/{warehouse_id}/items",
        headers=headers,
        json={"box_id": normal_box["id"], "name": "Linterna"},
    ).json()

    invalid_create_id = str(uuid4())
    invalid_create = sync_command(
        "item.create",
        invalid_create_id,
        {"box_id": medication_box_id, "name": "Alta sin caja física"},
    )
    rejected_create = push(client, headers, warehouse_id, [invalid_create])
    assert rejected_create.status_code == 400
    assert client.get(f"/api/warehouses/{warehouse_id}/items/{invalid_create_id}", headers=headers).status_code == 404

    before_medication = client.get(
        f"/api/warehouses/{warehouse_id}/items/{medication_item['id']}", headers=headers
    ).json()
    before_normal = client.get(
        f"/api/warehouses/{warehouse_id}/items/{normal_item['id']}", headers=headers
    ).json()
    with Session(engine) as db:
        before_logs = db.scalar(select(func.count(ChangeLog.seq)).where(ChangeLog.warehouse_id == warehouse_id))
        before_medication_boxes = db.scalar(
            select(func.count(MedicationBox.id)).where(MedicationBox.item_id == medication_item["id"])
        )

    mixed = push(
        client,
        headers,
        warehouse_id,
        [
            sync_command("stock.adjust", normal_item["id"], {"delta": 1}),
            sync_command("stock.adjust", medication_item["id"], {"delta": 1}),
        ],
    )
    assert mixed.status_code == 400

    rejected_medication_move = push(
        client,
        headers,
        warehouse_id,
        [sync_command("item.update", medication_item["id"], {"box_id": normal_box["id"]})],
    )
    assert rejected_medication_move.status_code == 400
    after_medication = client.get(
        f"/api/warehouses/{warehouse_id}/items/{medication_item['id']}", headers=headers
    ).json()
    after_normal = client.get(
        f"/api/warehouses/{warehouse_id}/items/{normal_item['id']}", headers=headers
    ).json()
    with Session(engine) as db:
        after_logs = db.scalar(select(func.count(ChangeLog.seq)).where(ChangeLog.warehouse_id == warehouse_id))
        after_medication_boxes = db.scalar(
            select(func.count(MedicationBox.id)).where(MedicationBox.item_id == medication_item["id"])
        )
        normal_movements = db.scalar(
            select(func.count(StockMovement.id)).where(StockMovement.item_id == normal_item["id"])
        )
        rejected_item_count = db.scalar(select(func.count(Item.id)).where(Item.id == invalid_create_id))

    assert (after_medication["stock"], after_medication["box_id"]) == (
        before_medication["stock"],
        before_medication["box_id"],
    )
    assert after_normal["stock"] == before_normal["stock"]
    assert after_logs == before_logs
    assert after_medication_boxes == before_medication_boxes == 1
    assert normal_movements == 1
    assert rejected_item_count == 0


def test_medication_box_changes_pull_incrementally_and_retries_do_not_advance_cursor(client):
    headers = signup_and_login(client, f"medication-sync-pull-{uuid4().hex}@example.com")
    warehouse_id = create_warehouse(client, headers, "Medication sync pull")["id"]
    item, _box_id = create_medication_item(client, headers, warehouse_id)
    item_url = f"/api/warehouses/{warehouse_id}/items/{item['id']}"
    boxes_url = f"{item_url}/medication-boxes"

    initial_pull = client.get(
        "/api/sync/pull", headers=headers, params={"warehouse_id": warehouse_id, "since_seq": 0}
    )
    assert initial_pull.status_code == 200
    cursor = initial_pull.json()["last_seq"]

    command_id = str(uuid4())
    add_payload = {
        "expiry_month": 4,
        "expiry_year": 2029,
        "content_level": "poco",
        "command_id": command_id,
    }
    added = client.post(boxes_url, headers=headers, json=add_payload)
    retried = client.post(boxes_url, headers=headers, json=add_payload)
    assert added.status_code == retried.status_code == 201
    assert added.json()["medication_box"]["id"] == retried.json()["medication_box"]["id"]

    changed_command = dict(add_payload, expiry_month=5)
    assert client.post(boxes_url, headers=headers, json=changed_command).status_code == 409
    medication_box_id = added.json()["medication_box"]["id"]
    updated = client.patch(
        f"{boxes_url}/{medication_box_id}", headers=headers, json={"content_level": "mucho"}
    )
    assert updated.status_code == 200
    removed = client.post(
        f"{boxes_url}/{medication_box_id}/remove",
        headers=headers,
        json={"command_id": str(uuid4())},
    )
    assert removed.status_code == 200
    incremental = client.get(
        "/api/sync/pull",
        headers=headers,
        params={"warehouse_id": warehouse_id, "since_seq": cursor},
    )
    assert incremental.status_code == 200
    changes = incremental.json()["changes"]
    assert [(change["entity_type"], change["action"]) for change in changes] == [
        ("medication_box", "create"),
        ("stock", "adjust"),
        ("medication_box", "update"),
        ("medication_box", "remove"),
        ("stock", "adjust"),
    ]
    next_cursor = incremental.json()["last_seq"]
    assert next_cursor > cursor

    no_new_changes = client.get(
        "/api/sync/pull",
        headers=headers,
        params={"warehouse_id": warehouse_id, "since_seq": next_cursor},
    )
    assert no_new_changes.json()["changes"] == []
    assert no_new_changes.json()["last_seq"] == next_cursor

    renamed = client.patch(item_url, headers=headers, json={"name": "Antiinflamatorio actualizado"})
    assert renamed.status_code == 200
    rename_pull = client.get(
        "/api/sync/pull",
        headers=headers,
        params={"warehouse_id": warehouse_id, "since_seq": next_cursor},
    )
    assert [(change["entity_type"], change["action"]) for change in rename_pull.json()["changes"]] == [
        ("item", "update")
    ]
    conflict_cursor = rename_pull.json()["last_seq"]
    stale_update = sync_command(
        "item.update",
        item["id"],
        {"name": "Nombre sin actualizar"},
        base_version=item["version"],
    )
    first_conflict = push(client, headers, warehouse_id, [stale_update])
    retried_conflict = push(client, headers, warehouse_id, [stale_update])
    assert first_conflict.status_code == retried_conflict.status_code == 200
    assert len(first_conflict.json()["conflicts"]) == len(retried_conflict.json()["conflicts"]) == 1
    assert first_conflict.json()["last_seq"] == retried_conflict.json()["last_seq"] == conflict_cursor

    conflict_pull = client.get(
        "/api/sync/pull",
        headers=headers,
        params={"warehouse_id": warehouse_id, "since_seq": conflict_cursor},
    )
    assert conflict_pull.json()["changes"] == []
    assert conflict_pull.json()["last_seq"] == conflict_cursor
    assert len(conflict_pull.json()["conflicts"]) == 1
    resolved = client.post(
        "/api/sync/resolve",
        headers=headers,
        json={
            "warehouse_id": warehouse_id,
            "conflict_id": first_conflict.json()["conflicts"][0]["id"],
            "resolution": "keep_server",
        },
    )
    assert resolved.status_code == 200
    after_resolution = client.get(
        "/api/sync/pull",
        headers=headers,
        params={"warehouse_id": warehouse_id, "since_seq": conflict_cursor},
    )
    assert after_resolution.json()["changes"] == []
    assert after_resolution.json()["last_seq"] == conflict_cursor


def test_sync_push_rejects_stale_cross_kind_moves_before_conflict_creation(client):
    headers = signup_and_login(client, f"medication-sync-conflict-{uuid4().hex}@example.com")
    warehouse_id = create_warehouse(client, headers, "Medication sync conflict")["id"]
    item, medication_box_id = create_medication_item(client, headers, warehouse_id)
    normal_box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes", headers=headers, json={"name": "Normal"}
    ).json()
    item_url = f"/api/warehouses/{warehouse_id}/items/{item['id']}"
    assert client.patch(item_url, headers=headers, json={"name": "Nombre actual"}).status_code == 200

    stale_move = sync_command(
        "item.update",
        item["id"],
        {"box_id": normal_box["id"]},
        base_version=item["version"],
    )
    rejected = push(client, headers, warehouse_id, [stale_move])
    assert rejected.status_code == 400
    current_item = client.get(item_url, headers=headers).json()
    assert current_item["box_id"] == medication_box_id
    assert current_item["name"] == "Nombre actual"


def test_sync_box_commands_keep_medication_hierarchy_and_type_immutable(client):
    headers = signup_and_login(client, f"medication-sync-box-{uuid4().hex}@example.com")
    warehouse_id = create_warehouse(client, headers, "Medication sync boxes")["id"]
    medication_root = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        headers=headers,
        json={"name": "Botiquín", "kind": "medication"},
    ).json()
    normal_root = client.post(
        f"/api/warehouses/{warehouse_id}/boxes", headers=headers, json={"name": "Normal"}
    ).json()

    invalid_inbound_id = str(uuid4())
    invalid_inbound = push(
        client,
        headers,
        warehouse_id,
        [
            sync_command(
                "box.create",
                invalid_inbound_id,
                {"name": "Entrada de medicamentos", "kind": "medication", "is_inbound": True},
            )
        ],
    )
    assert invalid_inbound.status_code == 400
    assert client.get(
        f"/api/warehouses/{warehouse_id}/boxes/{invalid_inbound_id}", headers=headers
    ).status_code == 404

    invalid_child_id = str(uuid4())
    invalid_child = push(
        client,
        headers,
        warehouse_id,
        [
            sync_command(
                "box.create",
                invalid_child_id,
                {"parent_box_id": medication_root["id"], "name": "Normal child"},
            )
        ],
    )
    assert invalid_child.status_code == 400
    assert client.get(
        f"/api/warehouses/{warehouse_id}/boxes/{invalid_child_id}", headers=headers
    ).status_code == 404

    medication_child_id = str(uuid4())
    created_medication_child = push(
        client,
        headers,
        warehouse_id,
        [
            sync_command(
                "box.create",
                medication_child_id,
                {"parent_box_id": medication_root["id"], "name": "Estante", "kind": "medication"},
            )
        ],
    )
    assert created_medication_child.status_code == 200
    medication_child = client.get(
        f"/api/warehouses/{warehouse_id}/boxes/{medication_child_id}", headers=headers
    ).json()
    assert medication_child["kind"] == "medication"
    assert medication_child["parent_box_id"] == medication_root["id"]

    changed_kind = push(
        client,
        headers,
        warehouse_id,
        [sync_command("box.update", medication_child_id, {"kind": "normal"})],
    )
    assert changed_kind.status_code == 400
    incompatible_move = push(
        client,
        headers,
        warehouse_id,
        [sync_command("box.move", normal_root["id"], {"new_parent_box_id": medication_root["id"]})],
    )
    assert incompatible_move.status_code == 400
    allowed_move = push(
        client,
        headers,
        warehouse_id,
        [sync_command("box.move", medication_child_id, {"new_parent_box_id": normal_root["id"]})],
    )
    assert allowed_move.status_code == 200
    moved_child = client.get(
        f"/api/warehouses/{warehouse_id}/boxes/{medication_child_id}", headers=headers
    ).json()
    assert moved_child["kind"] == "medication"
    assert moved_child["parent_box_id"] == normal_root["id"]
