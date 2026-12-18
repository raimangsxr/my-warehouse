from datetime import UTC, datetime
from urllib.parse import urlsplit
from uuid import uuid4

import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_warehouse_roles import create_warehouse, signup_and_login

from app.api.v1.endpoints import intake as intake_endpoint
from app.db.session import engine
from app.models.activity_event import ActivityEvent
from app.models.box import Box
from app.models.change_log import ChangeLog
from app.models.intake_batch import IntakeBatch
from app.models.intake_draft import IntakeDraft, IntakeDraftMedicationBox
from app.models.item import Item
from app.models.medication_box import MedicationBox
from app.models.stock_movement import StockMovement
from app.services import intake_processing


def test_intake_accepts_active_medication_target_and_rejects_foreign_or_deleted_boxes(client):
    headers = signup_and_login(client, f"medication-intake-{uuid4().hex}@example.com")
    warehouse_id = create_warehouse(client, headers, "Medication intake restrictions")["id"]
    other_warehouse_id = create_warehouse(client, headers, "Other medication intake")["id"]
    medication_box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        headers=headers,
        json={"name": "Botiquín", "kind": "medication"},
    )
    assert medication_box.status_code == 201
    foreign_box = client.post(
        f"/api/warehouses/{other_warehouse_id}/boxes",
        headers=headers,
        json={"name": "Botiquín ajeno", "kind": "medication"},
    )
    assert foreign_box.status_code == 201

    intake_url = f"/api/warehouses/{warehouse_id}/intake/batches"
    created = client.post(
        intake_url,
        headers=headers,
        json={"target_box_id": medication_box.json()["id"], "name": "Lote médico"},
    )
    assert created.status_code == 201
    assert created.json()["batch"]["target_box_kind"] == "medication"
    batch_id = created.json()["batch"]["id"]
    draft_id = str(uuid4())

    foreign_target = client.post(
        intake_url,
        headers=headers,
        json={"target_box_id": foreign_box.json()["id"], "name": "Destino ajeno"},
    )
    assert foreign_target.status_code == 404
    with Session(engine) as db:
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

    incomplete_commit = client.post(
        f"{intake_url}/{batch_id}/commit",
        headers=headers,
        json={"include_review": False},
    )
    assert incomplete_commit.status_code == 200
    assert incomplete_commit.json()["created"] == 0
    assert incomplete_commit.json()["skipped"] == 1
    with Session(engine) as db:
        assert db.scalar(select(func.count(Item.id)).where(Item.warehouse_id == warehouse_id)) == 0
        assert db.scalar(
            select(func.count(StockMovement.id)).where(StockMovement.warehouse_id == warehouse_id)
        ) == 0
        box = db.get(Box, medication_box.json()["id"])
        assert box is not None
        box.deleted_at = datetime.now(UTC)
        db.commit()

    deleted_target = client.post(
        intake_url,
        headers=headers,
        json={"target_box_id": medication_box.json()["id"], "name": "Destino eliminado"},
    )
    assert deleted_target.status_code == 404

    rejected_commit = client.post(
        f"{intake_url}/{batch_id}/commit",
        headers=headers,
        json={"include_review": False},
    )
    assert rejected_commit.status_code == 404
    assert client.get(f"/api/warehouses/{warehouse_id}/items", headers=headers).json() == []
    with Session(engine) as db:
        batch = db.get(IntakeBatch, batch_id)
        draft = db.get(IntakeDraft, draft_id)
        item_count = db.scalar(select(func.count(Item.id)).where(Item.warehouse_id == warehouse_id))
        movement_count = db.scalar(
            select(func.count(StockMovement.id)).where(StockMovement.warehouse_id == warehouse_id)
        )
        batch_count = db.scalar(
            select(func.count(IntakeBatch.id)).where(IntakeBatch.warehouse_id == warehouse_id)
        )
        assert batch is not None and batch.status == "review"
        assert draft is not None and draft.status == "ready" and draft.created_item_id is None
        assert batch_count == 1
        assert item_count == 0
        assert movement_count == 0


def test_medication_draft_boxes_are_persisted_editable_resizable_and_warehouse_scoped(client):
    headers = signup_and_login(client, f"medication-intake-drafts-{uuid4().hex}@example.com")
    warehouse_id = create_warehouse(client, headers, "Medication intake drafts")["id"]
    other_warehouse_id = create_warehouse(client, headers, "Other intake drafts")["id"]
    medication_box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        headers=headers,
        json={"name": "Botiquín", "kind": "medication"},
    )
    normal_box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes", headers=headers, json={"name": "Caja normal"}
    )
    created = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches",
        headers=headers,
        json={"target_box_id": normal_box.json()["id"], "name": "Revisión médica"},
    )
    batch_id = created.json()["batch"]["id"]
    draft_id = str(uuid4())
    first_box_id = str(uuid4())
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
                name="Antiséptico",
                tags=[],
                aliases=[],
                warnings=[],
                medication_boxes=[
                    IntakeDraftMedicationBox(
                        id=first_box_id,
                        warehouse_id=warehouse_id,
                        position=0,
                    )
                ],
            )
        )
        db.commit()

    drafts_url = f"/api/warehouses/{warehouse_id}/intake/drafts/{draft_id}"
    edited = client.patch(
        drafts_url,
        headers=headers,
        json={
            "medication_boxes": [
                {
                    "id": first_box_id,
                    "expiry_month": 9,
                    "expiry_year": 2027,
                    "content_level": "mucho",
                },
                {"expiry_month": 3, "expiry_year": 2027, "content_level": "poco"},
            ]
        },
    )
    assert edited.status_code == 200
    assert edited.json()["quantity"] == 2
    assert edited.json()["is_complete"] is True
    assert edited.json()["can_save"] is True
    assert [
        (box["expiry_month"], box["expiry_year"], box["content_level"])
        for box in edited.json()["medication_boxes"]
    ] == [(9, 2027, "mucho"), (3, 2027, "poco")]

    invalid_month = client.patch(
        drafts_url,
        headers=headers,
        json={"medication_boxes": [{"expiry_month": 13, "expiry_year": 2027, "content_level": "poco"}]},
    )
    assert invalid_month.status_code == 422

    reduced = client.patch(
        drafts_url,
        headers=headers,
        json={"medication_boxes": [{"id": first_box_id, "expiry_month": 9, "expiry_year": 2027}]},
    )
    assert reduced.status_code == 200
    assert reduced.json()["quantity"] == 1
    assert len(reduced.json()["medication_boxes"]) == 1
    refreshed = client.get(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}", headers=headers
    )
    assert refreshed.json()["batch"]["target_box_kind"] == "medication"
    assert refreshed.json()["drafts"][0]["medication_boxes"][0]["expiry_month"] == 9
    assert refreshed.json()["drafts"][0]["is_complete"] is False
    assert refreshed.json()["drafts"][0]["can_save"] is False

    cross_warehouse = client.patch(
        f"/api/warehouses/{other_warehouse_id}/intake/drafts/{draft_id}", headers=headers, json={}
    )
    assert cross_warehouse.status_code == 404
    with Session(engine) as db:
        rows = db.scalars(
            select(IntakeDraftMedicationBox).where(IntakeDraftMedicationBox.draft_id == draft_id)
        ).all()
        assert len(rows) == 1
        assert rows[0].warehouse_id == warehouse_id


def test_ai_processing_preserves_medication_box_proposals_and_reports_incomplete_metadata(
    client, monkeypatch
):
    headers = signup_and_login(client, f"medication-intake-ai-{uuid4().hex}@example.com")
    warehouse_id = create_warehouse(client, headers, "Medication intake AI")['id']
    medication_box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        headers=headers,
        json={"name": "Botiquín", "kind": "medication"},
    )
    normal_box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes", headers=headers, json={"name": "Caja normal"}
    )
    created = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches",
        headers=headers,
        json={"target_box_id": normal_box.json()["id"], "name": "Lote médico IA"},
    )
    batch_id = created.json()["batch"]["id"]
    draft_id = str(uuid4())
    row_id = str(uuid4())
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
                status="uploaded",
                position=0,
                name=None,
                tags=[],
                aliases=[],
                warnings=[],
                medication_boxes=[
                    IntakeDraftMedicationBox(
                        id=row_id,
                        warehouse_id=warehouse_id,
                        position=0,
                        expiry_month=9,
                    )
                ],
            )
        )
        db.commit()

    monkeypatch.setattr(
        intake_processing,
        "_process_photo_url",
        lambda **_kwargs: {
            "name": "Antihistamínico",
            "description": "Tratamiento",
            "tags": [],
            "aliases": [],
            "confidence": 0.9,
            "warnings": [],
            "llm_used": True,
        },
    )
    assert intake_processing.process_intake_batch(warehouse_id, batch_id) == 1

    detail = client.get(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}", headers=headers
    )
    assert detail.status_code == 200
    draft = detail.json()["drafts"][0]
    assert draft["status"] == "ready"
    assert draft["name"] == "Antihistamínico"
    assert draft["medication_boxes"] == [
        {
            "id": row_id,
            "position": 0,
            "expiry_month": 9,
            "expiry_year": None,
            "content_level": None,
        }
    ]
    assert draft["is_complete"] is False
    assert draft["can_save"] is False


def test_medication_batch_commit_creates_physical_stock_partial_and_retry_safe(
    client, monkeypatch, tmp_path
):
    headers = signup_and_login(client, f"medication-intake-commit-{uuid4().hex}@example.com")
    warehouse_id = create_warehouse(client, headers, "Medication intake commit")["id"]
    monkeypatch.setattr(intake_endpoint.settings, "media_root", str(tmp_path))
    medication_box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        headers=headers,
        json={"name": "Botiquín", "kind": "medication"},
    )
    assert medication_box.status_code == 201
    created = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches",
        headers=headers,
        json={"target_box_id": medication_box.json()["id"], "name": "Compra de medicamentos"},
    )
    assert created.status_code == 201
    batch_id = created.json()["batch"]["id"]
    png = b"\x89PNG\r\n\x1a\nintake test image"
    uploaded = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/photos",
        headers=headers,
        files=[
            ("files", ("one.png", png, "image/png")),
            ("files", ("two.png", png, "image/png")),
            ("files", ("incomplete.png", png, "image/png")),
        ],
    )
    assert uploaded.status_code == 201
    drafts = uploaded.json()["drafts"]
    assert len(drafts) == 3

    for index, draft in enumerate(drafts):
        row_id = draft["medication_boxes"][0]["id"]
        rows = (
            [
                {"id": row_id, "expiry_month": 9, "expiry_year": 2027, "content_level": "mucho"},
                {"expiry_month": 3, "expiry_year": 2027, "content_level": "poco"},
            ]
            if index == 0
            else (
                [{"id": row_id, "expiry_month": 1, "expiry_year": 2028, "content_level": "mucho"}]
                if index == 1
                else [{"id": row_id, "expiry_month": 11}]
            )
        )
        updated = client.patch(
            f"/api/warehouses/{warehouse_id}/intake/drafts/{draft['id']}",
            headers=headers,
            json={
                "name": "Antihistamínico" if index < 2 else "Pendiente",
                "status": "ready",
                "medication_boxes": rows,
            },
        )
        assert updated.status_code == 200
        assert updated.json()["can_save"] == (index < 2)

    intake_url = f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}"
    commit = client.post(f"{intake_url}/commit", headers=headers, json={})
    assert commit.status_code == 200
    assert (commit.json()["created"], commit.json()["skipped"], commit.json()["errors"]) == (2, 1, 0)
    assert commit.json()["batch"]["status"] == "review"

    items = client.get(f"/api/warehouses/{warehouse_id}/items", headers=headers).json()
    assert len(items) == 2
    assert {item["name"] for item in items} == {"Antihistamínico"}
    by_stock = {item["stock"]: item for item in items}
    assert set(by_stock) == {1, 2}
    assert by_stock[2]["next_expiry"] == "03/2027"
    assert by_stock[1]["next_expiry"] == "01/2028"
    for item in items:
        item_photo = tmp_path / warehouse_id / "items" / item["photo_url"].rsplit("/", 1)[-1]
        assert item_photo.is_file()

    intake_dir = tmp_path / warehouse_id / "intake" / batch_id
    assert intake_dir.is_dir()
    assert len(list(intake_dir.iterdir())) == 1
    repeat = client.post(f"{intake_url}/commit", headers=headers, json={})
    assert repeat.status_code == 200
    assert repeat.json()["created"] == 0
    assert repeat.json()["skipped"] == 1

    with Session(engine) as db:
        item_ids = [item["id"] for item in items]
        before_ledger = (
            db.scalar(
                select(func.count(StockMovement.id)).where(
                    StockMovement.warehouse_id == warehouse_id,
                    StockMovement.item_id.in_(item_ids),
                )
            ),
            db.scalar(
                select(func.count(MedicationBox.id)).where(
                    MedicationBox.warehouse_id == warehouse_id,
                    MedicationBox.item_id.in_(item_ids),
                )
            ),
        )
    rejected_quantity = client.patch(
        f"/api/warehouses/{warehouse_id}/intake/drafts/{drafts[0]['id']}",
        headers=headers,
        json={"quantity": 99},
    )
    assert rejected_quantity.status_code == 400
    assert client.get(f"/api/warehouses/{warehouse_id}/items", headers=headers).json() == items
    with Session(engine) as db:
        after_ledger = (
            db.scalar(
                select(func.count(StockMovement.id)).where(
                    StockMovement.warehouse_id == warehouse_id,
                    StockMovement.item_id.in_(item_ids),
                )
            ),
            db.scalar(
                select(func.count(MedicationBox.id)).where(
                    MedicationBox.warehouse_id == warehouse_id,
                    MedicationBox.item_id.in_(item_ids),
                )
            ),
        )
        assert after_ledger == before_ledger

    with Session(engine) as db:
        physical_boxes = db.scalars(
            select(MedicationBox).where(
                MedicationBox.warehouse_id == warehouse_id,
                MedicationBox.item_id.in_(item_ids),
            )
        ).all()
        movements = db.scalars(
            select(StockMovement).where(
                StockMovement.warehouse_id == warehouse_id,
                StockMovement.item_id.in_(item_ids),
            )
        ).all()
        created_box_events = db.scalar(
            select(func.count(ActivityEvent.id)).where(
                ActivityEvent.warehouse_id == warehouse_id,
                ActivityEvent.event_type == "medication_box.created",
            )
        )
        physical_box_changes = db.scalar(
            select(func.count(ChangeLog.seq)).where(
                ChangeLog.warehouse_id == warehouse_id,
                ChangeLog.entity_type == "medication_box",
                ChangeLog.action == "create",
            )
        )
        assert len(physical_boxes) == 3
        assert sum(movement.delta for movement in movements) == 3
        assert sum(item["stock"] for item in items) == len(physical_boxes)
        assert created_box_events == 3
        assert physical_box_changes == 3


def test_failed_medication_batch_commit_keeps_temp_photos_and_removes_copied_files(
    client, monkeypatch, tmp_path
):
    headers = signup_and_login(client, f"medication-intake-photo-failure-{uuid4().hex}@example.com")
    warehouse_id = create_warehouse(client, headers, "Medication intake photo failure")["id"]
    monkeypatch.setattr(intake_endpoint.settings, "media_root", str(tmp_path))
    medication_box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        headers=headers,
        json={"name": "Botiquín", "kind": "medication"},
    )
    created = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches",
        headers=headers,
        json={"target_box_id": medication_box.json()["id"], "name": "Lote con fallo"},
    )
    batch_id = created.json()["batch"]["id"]
    png = b"\x89PNG\r\n\x1a\nintake failure test image"
    uploaded = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/photos",
        headers=headers,
        files=[
            ("files", ("first.png", png, "image/png")),
            ("files", ("second.png", png, "image/png")),
        ],
    )
    drafts = uploaded.json()["drafts"]
    original_photo_urls = [draft["photo_url"] for draft in drafts]
    for draft in drafts:
        row_id = draft["medication_boxes"][0]["id"]
        updated = client.patch(
            f"/api/warehouses/{warehouse_id}/intake/drafts/{draft['id']}",
            headers=headers,
            json={
                "name": "Medicina",
                "status": "ready",
                "medication_boxes": [
                    {"id": row_id, "expiry_month": 5, "expiry_year": 2028, "content_level": "poco"}
                ],
            },
        )
        assert updated.status_code == 200

    original_create = intake_endpoint.create_medication_box_records

    def fail_after_writing_box(db, **kwargs):
        original_create(db, **kwargs)
        db.flush()
        raise RuntimeError("injected intake commit failure")

    monkeypatch.setattr(intake_endpoint, "create_medication_box_records", fail_after_writing_box)
    with pytest.raises(RuntimeError, match="injected intake commit failure"):
        client.post(
            f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/commit",
            headers=headers,
            json={},
        )

    detail = client.get(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}", headers=headers
    ).json()
    assert [draft["photo_url"] for draft in detail["drafts"]] == original_photo_urls
    assert all(draft["status"] == "ready" and draft["created_item_id"] is None for draft in detail["drafts"])
    original_photos = [
        tmp_path
        / warehouse_id
        / "intake"
        / batch_id
        / urlsplit(photo_url).path.rsplit("/", 1)[-1]
        for photo_url in original_photo_urls
    ]
    assert all(photo.is_file() for photo in original_photos)
    item_photo_dir = tmp_path / warehouse_id / "items"
    assert not item_photo_dir.exists() or list(item_photo_dir.iterdir()) == []
    with Session(engine) as db:
        assert db.scalar(select(func.count(Item.id)).where(Item.warehouse_id == warehouse_id)) == 0
        assert db.scalar(
            select(func.count(MedicationBox.id)).where(MedicationBox.warehouse_id == warehouse_id)
        ) == 0
        assert db.scalar(
            select(func.count(StockMovement.id)).where(StockMovement.warehouse_id == warehouse_id)
        ) == 0
