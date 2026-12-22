import time
from pathlib import Path
from urllib.parse import urlparse

from sqlalchemy import select
from sqlalchemy.orm import Session
from test_warehouse_roles import create_warehouse, signup_and_login

from app.core.config import settings
from app.db.session import engine
from app.models.activity_event import ActivityEvent
from app.models.box import Box
from app.models.box_transfer import BoxTransfer, TransferredEntityMarker
from app.models.change_log import ChangeLog
from app.models.intake_batch import IntakeBatch
from app.models.intake_draft import IntakeDraft
from app.models.item import Item
from app.models.item_favorite import ItemFavorite
from app.models.medication_box import MedicationBox
from app.models.stock_movement import StockMovement
from app.services import box_transfer_worker, box_transfer_workers
from app.services.box_transfer import review_box_transfer
from app.services.box_transfer_confirmation import confirm_box_transfer
from app.services.box_transfer_worker import process_box_transfer


def create_box(client, warehouse_id, headers, name, parent_box_id=None):
    response = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": name, "parent_box_id": parent_box_id},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def create_item(client, warehouse_id, box_id, headers, name):
    response = client.post(
        f"/api/warehouses/{warehouse_id}/items",
        json={"box_id": box_id, "name": name},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def _confirm_transfer(origin_id, destination_id, root_id, user_id):
    with Session(bind=engine) as db:
        review = review_box_transfer(
            db,
            origin_warehouse_id=origin_id,
            root_box_id=root_id,
            destination_warehouse_id=destination_id,
            current_user_id=user_id,
        )
        transfer = confirm_box_transfer(
            db,
            origin_warehouse_id=origin_id,
            root_box_id=root_id,
            destination_warehouse_id=destination_id,
            requester_user_id=user_id,
            idempotency_key="worker-test-key",
            fingerprint=review.fingerprint,
        )
        return transfer.id


def test_worker_moves_subtree_preserves_shared_media_and_cleans_intake(client, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "media_root", str(tmp_path))
    admin = signup_and_login(client, "transfer-worker@example.com")
    origin = create_warehouse(client, admin, "Worker origin")
    destination = create_warehouse(client, admin, "Worker destination")
    root = create_box(client, origin["id"], admin, "Garden")
    child = create_box(client, origin["id"], admin, "Tools", root["id"])
    other_box = create_box(client, origin["id"], admin, "Other")
    item = create_item(client, origin["id"], child["id"], admin, "Drill")
    shared_item = create_item(client, origin["id"], other_box["id"], admin, "Shared reference")

    original_relative = "items/transfer-photo.png"
    original_file = tmp_path / origin["id"] / original_relative
    original_file.parent.mkdir(parents=True, exist_ok=True)
    original_file.write_bytes(b"transfer-photo")
    original_url = f"/media/{origin['id']}/{original_relative}"

    with Session(bind=engine) as db:
        transferred_item = db.get(Item, item["id"])
        retained_item = db.get(Item, shared_item["id"])
        assert transferred_item is not None and retained_item is not None
        transferred_item.photo_url = original_url
        retained_item.photo_url = original_url
        medication = MedicationBox(
            warehouse_id=origin["id"],
            item_id=item["id"],
            expiry_month=8,
            expiry_year=2028,
            content_level="mucho",
            create_command_id="transfer-med-box",
            created_by=origin["created_by"],
        )
        db.add(medication)
        batch = IntakeBatch(
            warehouse_id=origin["id"],
            target_box_id=child["id"],
            created_by=origin["created_by"],
            name="Pending batch",
        )
        db.add(batch)
        db.flush()
        draft_relative = f"intake/{batch.id}/draft.png"
        draft_file = tmp_path / origin["id"] / draft_relative
        draft_file.parent.mkdir(parents=True, exist_ok=True)
        draft_file.write_bytes(b"intake-photo")
        draft = IntakeDraft(
            warehouse_id=origin["id"],
            batch_id=batch.id,
            photo_url=f"/media/{origin['id']}/intake/{batch.id}/draft.png",
            status="review",
            name="Draft image",
        )
        db.add(draft)
        db.add(ItemFavorite(user_id=origin["created_by"], item_id=item["id"]))
        db.add(
            ActivityEvent(
                warehouse_id=origin["id"],
                actor_user_id=origin["created_by"],
                event_type="item.updated",
                entity_type="item",
                entity_id=item["id"],
            )
        )
        db.commit()
        batch_id = batch.id
        medication_id = medication.id

    transfer_id = _confirm_transfer(origin["id"], destination["id"], root["id"], origin["created_by"])
    process_box_transfer(transfer_id)

    with Session(bind=engine) as db:
        transfer = db.get(BoxTransfer, transfer_id)
        transferred_root = db.get(Box, root["id"])
        transferred_child = db.get(Box, child["id"])
        transferred_item = db.get(Item, item["id"])
        retained_item = db.get(Item, shared_item["id"])
        assert transfer is not None and transfer.status == "completed"
        assert transfer.media_cleanup_completed_at is not None
        assert transferred_root is not None
        assert transferred_root.warehouse_id == destination["id"]
        assert transferred_root.parent_box_id is None
        assert transferred_child is not None
        assert transferred_child.warehouse_id == destination["id"]
        assert transferred_child.parent_box_id == root["id"]
        assert transferred_item is not None
        assert transferred_item.warehouse_id == destination["id"]
        assert transferred_item.photo_url != original_url
        assert retained_item is not None
        assert retained_item.warehouse_id == origin["id"]
        assert retained_item.photo_url != original_url
        assert retained_item.photo_url is not None
        preserved_path = Path(urlparse(retained_item.photo_url).path.removeprefix("/media/"))
        assert (tmp_path / preserved_path).read_bytes() == b"transfer-photo"
        assert db.get(IntakeBatch, batch_id) is None
        assert db.scalar(select(IntakeDraft).where(IntakeDraft.batch_id == batch_id)) is None
        moved_medication = db.get(MedicationBox, medication_id)
        assert moved_medication is not None and moved_medication.warehouse_id == destination["id"]
        assert db.scalar(
            select(StockMovement.id).where(
                StockMovement.warehouse_id == destination["id"],
                StockMovement.item_id == item["id"],
            )
        ) is not None
        assert db.scalar(
            select(ItemFavorite).where(
                ItemFavorite.user_id == origin["created_by"],
                ItemFavorite.item_id == item["id"],
            )
        ) is not None
        assert db.scalar(
            select(ActivityEvent.id).where(
                ActivityEvent.warehouse_id == destination["id"],
                ActivityEvent.entity_id == item["id"],
            )
        ) is not None
        assert db.get(TransferredEntityMarker, (origin["id"], "item", item["id"])) is not None
        assert db.scalar(
            select(ChangeLog.seq).where(
                ChangeLog.warehouse_id == origin["id"],
                ChangeLog.entity_id == item["id"],
                ChangeLog.action == "transferred_out",
            )
        ) is not None
        assert db.scalar(
            select(ChangeLog.seq).where(
                ChangeLog.warehouse_id == destination["id"],
                ChangeLog.entity_id == item["id"],
                ChangeLog.action == "create",
            )
        ) is not None

    assert not original_file.exists()
    assert not (tmp_path / origin["id"] / draft_relative).exists()
    destination_url = f"/api/private-media/{destination['id']}/transfers/{transfer_id}/items/{item['id']}.png"
    destination_photo = client.get(destination_url, headers=admin)
    assert destination_photo.status_code == 200
    assert destination_photo.content == b"transfer-photo"
    assert client.get(
        f"/api/private-media/{origin['id']}/{original_relative}", headers=admin,
    ).status_code == 404

    origin_activity = client.get(f"/api/warehouses/{origin['id']}/activity", headers=admin).json()
    destination_activity = client.get(f"/api/warehouses/{destination['id']}/activity", headers=admin).json()
    assert any(event["event_type"] == "box.transferred_out" and event["entity_id"] == root["id"] for event in origin_activity)
    assert any(event["event_type"] == "box.received" and event["entity_id"] == root["id"] for event in destination_activity)
    origin_export = client.get(f"/api/warehouses/{origin['id']}/export", headers=admin).json()
    destination_export = client.get(f"/api/warehouses/{destination['id']}/export", headers=admin).json()
    assert root["id"] not in {box["id"] for box in origin_export["boxes"]}
    assert item["id"] not in {entry["id"] for entry in origin_export["items"]}
    assert root["id"] in {box["id"] for box in destination_export["boxes"]}
    assert item["id"] in {entry["id"] for entry in destination_export["items"]}
    by_qr = client.get(f"/api/boxes/by-qr/{root['qr_token']}", headers=admin)
    by_short_code = client.get(f"/api/boxes/resolve/{root['short_code']}", headers=admin)
    assert by_qr.status_code == 200 and by_qr.json()["warehouse_id"] == destination["id"]
    assert by_short_code.status_code == 200 and by_short_code.json()["warehouse_id"] == destination["id"]
    outsider = signup_and_login(client, "transfer-worker-qr-outsider@example.com")
    assert client.get(f"/api/boxes/by-qr/{root['qr_token']}", headers=outsider).status_code == 403
    origin_progress = client.get(
        f"/api/warehouses/{origin['id']}/transfers/{transfer_id}", headers=admin,
    )
    destination_progress = client.get(
        f"/api/warehouses/{destination['id']}/transfers/{transfer_id}", headers=admin,
    )
    assert origin_progress.status_code == 200
    assert origin_progress.json()["status"] == "completed"
    assert origin_progress.json()["destination_warehouse_id"] == destination["id"]
    assert origin_progress.json()["prepared_boxes"] == origin_progress.json()["total_boxes"] == 2
    assert origin_progress.json()["prepared_items"] == origin_progress.json()["total_items"] == 1
    assert destination_progress.status_code == 200
    assert destination_progress.json()["destination_warehouse_id"] == destination["id"]
    assert destination_progress.json()["status"] == "completed"


def test_worker_failure_keeps_origin_and_releases_transfer_guard(client, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "media_root", str(tmp_path))
    admin = signup_and_login(client, "transfer-worker-failure@example.com")
    origin = create_warehouse(client, admin, "Failure origin")
    destination = create_warehouse(client, admin, "Failure destination")
    root = create_box(client, origin["id"], admin, "Root with missing photo")
    item = create_item(client, origin["id"], root["id"], admin, "Missing image")
    with Session(bind=engine) as db:
        stored_item = db.get(Item, item["id"])
        assert stored_item is not None
        stored_item.photo_url = f"/media/{origin['id']}/items/missing.png"
        db.commit()

    transfer_id = _confirm_transfer(origin["id"], destination["id"], root["id"], origin["created_by"])
    process_box_transfer(transfer_id)

    with Session(bind=engine) as db:
        transfer = db.get(BoxTransfer, transfer_id)
        stored_box = db.get(Box, root["id"])
        stored_item = db.get(Item, item["id"])
        assert transfer is not None and transfer.status == "failed"
        assert stored_box is not None and stored_box.warehouse_id == origin["id"]
        assert stored_item is not None and stored_item.warehouse_id == origin["id"]
        assert db.scalar(
            select(BoxTransfer.id).where(
                BoxTransfer.origin_warehouse_id == origin["id"],
                BoxTransfer.status.in_(("queued", "preparing", "committing")),
            )
        ) is None
        assert client.get(
            f"/api/warehouses/{origin['id']}/boxes/{root['id']}", headers=admin,
        ).status_code == 200


def test_background_worker_retries_post_commit_media_cleanup(client, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "media_root", str(tmp_path))
    monkeypatch.setattr(box_transfer_workers, "_CLEANUP_RETRY_SECONDS", 0.01)
    admin = signup_and_login(client, "transfer-worker-cleanup-retry@example.com")
    origin = create_warehouse(client, admin, "Cleanup retry origin")
    destination = create_warehouse(client, admin, "Cleanup retry destination")
    root = create_box(client, origin["id"], admin, "Cleanup retry root")
    item = create_item(client, origin["id"], root["id"], admin, "Cleanup retry photo")
    photo_path = tmp_path / origin["id"] / "items" / "retry.png"
    photo_path.parent.mkdir(parents=True, exist_ok=True)
    photo_path.write_bytes(b"retry-photo")
    with Session(bind=engine) as db:
        stored_item = db.get(Item, item["id"])
        assert stored_item is not None
        stored_item.photo_url = f"/media/{origin['id']}/items/retry.png"
        db.commit()
    transfer_id = _confirm_transfer(origin["id"], destination["id"], root["id"], origin["created_by"])

    original_cleanup = box_transfer_worker._cleanup_old_sources
    cleanup_attempts = 0

    def fail_once_then_cleanup(current_transfer_id: str) -> None:
        nonlocal cleanup_attempts
        cleanup_attempts += 1
        if cleanup_attempts == 1:
            raise OSError("temporary quarantine failure")
        original_cleanup(current_transfer_id)

    monkeypatch.setattr(box_transfer_worker, "_cleanup_old_sources", fail_once_then_cleanup)
    assert box_transfer_workers.ensure_box_transfer_worker(transfer_id) is True

    deadline = time.monotonic() + 5
    cleanup_completed = False
    while time.monotonic() < deadline:
        with Session(bind=engine) as db:
            transfer = db.get(BoxTransfer, transfer_id)
            cleanup_completed = transfer is not None and transfer.media_cleanup_completed_at is not None
        if cleanup_completed:
            break
        time.sleep(0.01)

    assert cleanup_completed is True
    assert cleanup_attempts == 2


def test_startup_resume_completes_persisted_preparing_transfer(client, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "media_root", str(tmp_path))
    admin = signup_and_login(client, "transfer-worker-restart@example.com")
    origin = create_warehouse(client, admin, "Restart origin")
    destination = create_warehouse(client, admin, "Restart destination")
    root = create_box(client, origin["id"], admin, "Restart root")
    item = create_item(client, origin["id"], root["id"], admin, "Restart photo")
    photo_path = tmp_path / origin["id"] / "items" / "restart.png"
    photo_path.parent.mkdir(parents=True, exist_ok=True)
    photo_path.write_bytes(b"restart-photo")
    with Session(bind=engine) as db:
        stored_item = db.get(Item, item["id"])
        assert stored_item is not None
        stored_item.photo_url = f"/media/{origin['id']}/items/restart.png"
        db.commit()

    transfer_id = _confirm_transfer(origin["id"], destination["id"], root["id"], origin["created_by"])
    assert box_transfer_worker._begin_or_resume(transfer_id) == "active"
    with Session(bind=engine) as db:
        stored = db.get(BoxTransfer, transfer_id)
        assert stored is not None and stored.status == "preparing"
        assert stored.media_manifest_json is not None

    assert box_transfer_workers.resume_box_transfers() == 1
    deadline = time.monotonic() + 5
    completed = False
    while time.monotonic() < deadline:
        with Session(bind=engine) as db:
            stored = db.get(BoxTransfer, transfer_id)
            completed = stored is not None and stored.status == "completed" and stored.media_cleanup_completed_at is not None
        if completed:
            break
        time.sleep(0.01)

    assert completed is True
    with Session(bind=engine) as db:
        moved_item = db.get(Item, item["id"])
        assert moved_item is not None and moved_item.warehouse_id == destination["id"]
        assert moved_item.photo_url is not None
        target = Path(moved_item.photo_url.removeprefix("/media/"))
        assert (tmp_path / target).read_bytes() == b"restart-photo"
    assert not photo_path.exists()
