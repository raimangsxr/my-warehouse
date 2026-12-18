from uuid import uuid4

from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_warehouse_roles import create_warehouse, signup_and_login

from app.db.session import engine
from app.models.intake_batch import IntakeBatch
from app.models.intake_draft import IntakeDraft
from app.models.item import Item
from app.models.stock_movement import StockMovement


def test_intake_rejects_medication_targets_before_creating_items_or_stock(client):
    headers = signup_and_login(client, f"medication-intake-{uuid4().hex}@example.com")
    warehouse_id = create_warehouse(client, headers, "Medication intake restrictions")["id"]
    medication_box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        headers=headers,
        json={"name": "Botiquín", "kind": "medication"},
    )
    assert medication_box.status_code == 201
    normal_box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes", headers=headers, json={"name": "Caja normal"}
    )
    assert normal_box.status_code == 201

    intake_url = f"/api/warehouses/{warehouse_id}/intake/batches"
    rejected_creation = client.post(
        intake_url,
        headers=headers,
        json={"target_box_id": medication_box.json()["id"], "name": "Lote incompatible"},
    )
    assert rejected_creation.status_code == 400
    with Session(engine) as db:
        assert db.scalar(select(func.count(IntakeBatch.id))) == 0

    created = client.post(
        intake_url,
        headers=headers,
        json={"target_box_id": normal_box.json()["id"], "name": "Lote normal"},
    )
    assert created.status_code == 201
    batch_id = created.json()["batch"]["id"]
    draft_id = str(uuid4())
    with Session(engine) as db:
        batch = db.get(IntakeBatch, batch_id)
        assert batch is not None
        batch.target_box_id = medication_box.json()["id"]
        db.add(
            IntakeDraft(
                id=draft_id,
                warehouse_id=warehouse_id,
                batch_id=batch_id,
                photo_url="https://example.com/temporary-intake-photo.png",
                status="ready",
                position=0,
                name="No debe guardarse",
                tags=[],
                aliases=[],
                warnings=[],
            )
        )
        db.commit()

    rejected_commit = client.post(
        f"{intake_url}/{batch_id}/commit",
        headers=headers,
        json={"include_review": False},
    )
    assert rejected_commit.status_code == 400
    assert client.get(f"/api/warehouses/{warehouse_id}/items", headers=headers).json() == []
    with Session(engine) as db:
        batch = db.get(IntakeBatch, batch_id)
        draft = db.get(IntakeDraft, draft_id)
        item_count = db.scalar(select(func.count(Item.id)).where(Item.warehouse_id == warehouse_id))
        movement_count = db.scalar(
            select(func.count(StockMovement.id)).where(StockMovement.warehouse_id == warehouse_id)
        )
        assert batch is not None and batch.status == "drafting"
        assert draft is not None and draft.status == "ready" and draft.created_item_id is None
        assert item_count == 0
        assert movement_count == 0
