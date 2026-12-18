from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_warehouse_roles import create_warehouse, signup_and_login

from app.db.session import engine
from app.models.box import Box
from app.models.item import Item
from app.models.medication_box import MedicationBox
from app.models.stock_movement import StockMovement
from app.models.warehouse import Warehouse


def create_medication_item(client, headers, warehouse_id: str) -> tuple[str, str]:
    medication_box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        headers=headers,
        json={"name": "Botiquín", "kind": "medication"},
    )
    assert medication_box.status_code == 201
    created = client.post(
        f"/api/warehouses/{warehouse_id}/items",
        headers=headers,
        json={
            "box_id": medication_box.json()["id"],
            "name": "Analgésico",
            "medication_box": {
                "expiry_month": 12,
                "expiry_year": 2027,
                "content_level": "mucho",
                "command_id": str(uuid4()),
            },
        },
    )
    assert created.status_code == 201
    return medication_box.json()["id"], created.json()["id"]


def warehouse_snapshot_counts(warehouse_id: str) -> tuple[str, int, int, int, int]:
    with Session(engine) as db:
        warehouse = db.get(Warehouse, warehouse_id)
        assert warehouse is not None
        return (
            warehouse.name,
            db.scalar(select(func.count(Box.id)).where(Box.warehouse_id == warehouse_id)) or 0,
            db.scalar(select(func.count(Item.id)).where(Item.warehouse_id == warehouse_id)) or 0,
            db.scalar(
                select(func.count(StockMovement.id)).where(StockMovement.warehouse_id == warehouse_id)
            )
            or 0,
            db.scalar(
                select(func.count(MedicationBox.id)).where(MedicationBox.warehouse_id == warehouse_id)
            )
            or 0,
        )


def test_medication_export_import_roundtrip_preserves_available_and_removed_history(client):
    headers = signup_and_login(client, f"medication-transfer-{uuid4().hex}@example.com")
    source_id = create_warehouse(client, headers, "Medication source")["id"]
    source_box_id, source_item_id = create_medication_item(client, headers, source_id)
    item_boxes_url = f"/api/warehouses/{source_id}/items/{source_item_id}/medication-boxes"

    second = client.post(
        item_boxes_url,
        headers=headers,
        json={
            "expiry_month": 3,
            "expiry_year": 2028,
            "content_level": "poco",
            "command_id": str(uuid4()),
        },
    )
    assert second.status_code == 201
    removed = client.post(
        f"{item_boxes_url}/{second.json()['medication_box']['id']}/remove",
        headers=headers,
        json={"command_id": str(uuid4())},
    )
    assert removed.status_code == 200

    zero_stock_item = client.post(
        f"/api/warehouses/{source_id}/items",
        headers=headers,
        json={
            "box_id": source_box_id,
            "name": "Antihistamínico agotado",
            "medication_box": {
                "expiry_month": 1,
                "expiry_year": 2026,
                "content_level": "poco",
                "command_id": str(uuid4()),
            },
        },
    )
    assert zero_stock_item.status_code == 201
    zero_stock_item_id = zero_stock_item.json()["id"]
    zero_stock_boxes_url = (
        f"/api/warehouses/{source_id}/items/{zero_stock_item_id}/medication-boxes"
    )
    zero_stock_box = client.get(zero_stock_boxes_url, headers=headers).json()[0]
    zero_stock_removed = client.post(
        f"{zero_stock_boxes_url}/{zero_stock_box['id']}/remove",
        headers=headers,
        json={"command_id": str(uuid4())},
    )
    assert zero_stock_removed.status_code == 200

    exported = client.get(f"/api/warehouses/{source_id}/export", headers=headers)
    assert exported.status_code == 200
    snapshot = exported.json()
    assert snapshot["schema_version"] == 2
    assert any(box["kind"] == "medication" for box in snapshot["boxes"])
    assert len(snapshot["medication_boxes"]) == 3
    assert sum(box["removed_at"] is not None for box in snapshot["medication_boxes"]) == 2

    target_id = create_warehouse(client, headers, "Medication target")["id"]
    imported = client.post(
        f"/api/warehouses/{target_id}/import", headers=headers, json=snapshot
    )
    assert imported.status_code == 200, imported.text
    assert imported.json()["medication_boxes_upserted"] == 3

    target_items = client.get(f"/api/warehouses/{target_id}/items", headers=headers)
    assert target_items.status_code == 200
    item = next(entry for entry in target_items.json() if entry["name"] == "Analgésico")
    assert item["stock"] == 1
    assert item["next_expiry"] == "12/2027"
    zero_item = next(entry for entry in target_items.json() if entry["name"] == "Antihistamínico agotado")
    assert zero_item["stock"] == 0
    assert zero_item["next_expiry"] is None

    with Session(engine) as db:
        imported_boxes = db.scalars(
            select(MedicationBox)
            .where(MedicationBox.warehouse_id == target_id, MedicationBox.item_id == item["id"])
            .order_by(MedicationBox.expiry_year, MedicationBox.expiry_month)
        ).all()
        assert len(imported_boxes) == 2
        assert sum(box.removed_at is not None for box in imported_boxes) == 1
        imported_item = db.get(Item, item["id"])
        assert imported_item is not None
        imported_parent = db.get(Box, imported_item.box_id)
        assert imported_parent is not None and imported_parent.kind == "medication"
        movement_notes = db.scalars(
            select(StockMovement.note).where(
                StockMovement.warehouse_id == target_id,
                StockMovement.item_id == item["id"],
            )
        ).all()
        assert sum(note.startswith("medication-box:add:") for note in movement_notes) == 2
        assert sum(note.startswith("medication-box:remove:") for note in movement_notes) == 1

        imported_zero_boxes = db.scalars(
            select(MedicationBox).where(
                MedicationBox.warehouse_id == target_id,
                MedicationBox.item_id == zero_item["id"],
            )
        ).all()
        assert len(imported_zero_boxes) == 1 and imported_zero_boxes[0].removed_at is not None


def test_incomplete_medication_snapshots_are_rejected_without_partial_changes(client):
    headers = signup_and_login(client, f"medication-transfer-incomplete-{uuid4().hex}@example.com")
    source_id = create_warehouse(client, headers, "Medication source name")["id"]
    _box_id, item_id = create_medication_item(client, headers, source_id)
    boxes_url = f"/api/warehouses/{source_id}/items/{item_id}/medication-boxes"
    added = client.post(
        boxes_url,
        headers=headers,
        json={
            "expiry_month": 2,
            "expiry_year": 2029,
            "content_level": "poco",
            "command_id": str(uuid4()),
        },
    )
    assert added.status_code == 201
    snapshot = client.get(f"/api/warehouses/{source_id}/export", headers=headers).json()
    target_id = create_warehouse(client, headers, "Must remain unchanged")["id"]
    before = warehouse_snapshot_counts(target_id)

    incomplete_history = {**snapshot, "warehouse": {**snapshot["warehouse"], "name": "Partial name"}}
    incomplete_history["stock_movements"] = [
        movement
        for movement in snapshot["stock_movements"]
        if not (movement["note"] or "").startswith("medication-box:add:")
    ]
    rejected = client.post(
        f"/api/warehouses/{target_id}/import", headers=headers, json=incomplete_history
    )
    assert rejected.status_code == 400
    assert warehouse_snapshot_counts(target_id) == before

    incompatible_hierarchy = {
        **snapshot,
        "warehouse": {**snapshot["warehouse"], "name": "Invalid hierarchy"},
        "boxes": [dict(box) for box in snapshot["boxes"]],
    }
    medication_parent_id = next(
        box["id"] for box in incompatible_hierarchy["boxes"] if box["kind"] == "medication"
    )
    normal_child = next(
        box for box in incompatible_hierarchy["boxes"] if box["kind"] == "normal"
    )
    normal_child["parent_box_id"] = medication_parent_id
    rejected = client.post(
        f"/api/warehouses/{target_id}/import", headers=headers, json=incompatible_hierarchy
    )
    assert rejected.status_code == 400
    assert warehouse_snapshot_counts(target_id) == before

    missing_physical_boxes = {**snapshot, "warehouse": {**snapshot["warehouse"], "name": "Partial name"}}
    missing_physical_boxes["medication_boxes"] = []
    rejected = client.post(
        f"/api/warehouses/{target_id}/import", headers=headers, json=missing_physical_boxes
    )
    assert rejected.status_code == 400
    assert warehouse_snapshot_counts(target_id) == before


def test_legacy_version_one_export_without_kind_imports_as_normal(client):
    headers = signup_and_login(client, f"legacy-transfer-{uuid4().hex}@example.com")
    source_id = create_warehouse(client, headers, "Legacy source")["id"]
    normal_box = client.post(
        f"/api/warehouses/{source_id}/boxes", headers=headers, json={"name": "Normal shelf"}
    )
    assert normal_box.status_code == 201
    item = client.post(
        f"/api/warehouses/{source_id}/items",
        headers=headers,
        json={"box_id": normal_box.json()["id"], "name": "Normal item"},
    )
    assert item.status_code == 201

    snapshot = client.get(f"/api/warehouses/{source_id}/export", headers=headers).json()
    snapshot.pop("schema_version")
    snapshot.pop("medication_boxes")
    for box in snapshot["boxes"]:
        box.pop("kind")

    target_id = create_warehouse(client, headers, "Legacy target")["id"]
    imported = client.post(f"/api/warehouses/{target_id}/import", headers=headers, json=snapshot)
    assert imported.status_code == 200, imported.text
    with Session(engine) as db:
        kinds = db.scalars(select(Box.kind).where(Box.warehouse_id == target_id)).all()
        assert all(kind == "normal" for kind in kinds)
