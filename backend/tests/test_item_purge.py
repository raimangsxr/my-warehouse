from pathlib import Path
from urllib.parse import urlsplit

import pytest
from fastapi import HTTPException
from sqlalchemy import select
from sqlalchemy.orm import Session
from test_warehouse_roles import create_warehouse, invite_and_accept, signup_and_login

from app.api.v1.endpoints import items as item_endpoints
from app.core.config import settings
from app.db.session import engine
from app.models.activity_event import ActivityEvent
from app.models.intake_batch import IntakeBatch
from app.models.intake_draft import IntakeDraft
from app.models.item import Item
from app.models.item_favorite import ItemFavorite
from app.models.item_tombstone import ItemTombstone
from app.models.processed_command import ProcessedCommand
from app.models.stock_movement import StockMovement
from app.models.sync_conflict import SyncConflict
from app.models.user import User
from app.services.item_media import recover_quarantined_item_photos


def create_item(client, headers, warehouse_id: str, name: str = "Taladro", photo_url: str | None = None) -> dict:
    box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": "Herramientas"},
        headers=headers,
    )
    assert box.status_code == 201
    item = client.post(
        f"/api/warehouses/{warehouse_id}/items",
        json={"box_id": box.json()["id"], "name": name, **({"photo_url": photo_url} if photo_url else {})},
        headers=headers,
    )
    assert item.status_code == 201
    return item.json()


def purge(client, headers, warehouse_id: str, item_id: str):
    return client.delete(f"/api/warehouses/{warehouse_id}/items/{item_id}/purge", headers=headers)


def upload_photo(client, headers, warehouse_id: str) -> str:
    response = client.post(
        "/api/photos/upload",
        params={"warehouse_id": warehouse_id},
        files={"file": ("item.png", b"local-image-bytes", "image/png")},
        headers=headers,
    )
    assert response.status_code == 201
    return response.json()["photo_url"]


def local_photo_path(media_root: Path, warehouse_id: str, photo_url: str) -> Path:
    path = urlsplit(photo_url).path
    return media_root / warehouse_id / path.rsplit(f"/{warehouse_id}/", 1)[1]


def test_purge_requires_administrator_and_a_trashed_item(client):
    owner = signup_and_login(client, "purge-owner@example.com")
    contributor = signup_and_login(client, "purge-contributor@example.com")
    outsider = signup_and_login(client, "purge-outsider@example.com")
    warehouse = create_warehouse(client, owner)
    other_warehouse = create_warehouse(client, outsider)
    invite_and_accept(client, warehouse["id"], owner, contributor, "purge-contributor@example.com")
    active_item = create_item(client, owner, warehouse["id"])
    foreign_item = create_item(client, outsider, other_warehouse["id"], "Foreign")

    assert purge(client, owner, warehouse["id"], active_item["id"]).status_code == 409
    assert purge(client, owner, warehouse["id"], foreign_item["id"]).status_code == 404
    assert purge(client, owner, warehouse["id"], "missing-item").status_code == 404
    with Session(engine) as db:
        persisted = db.get(Item, active_item["id"])
        assert persisted is not None and persisted.deleted_at is None
        assert db.get(ItemTombstone, (warehouse["id"], active_item["id"])) is None
    assert client.delete(
        f"/api/warehouses/{warehouse['id']}/items/{active_item['id']}", headers=owner
    ).status_code == 200
    assert purge(client, contributor, warehouse["id"], active_item["id"]).status_code == 403
    assert client.get(
        f"/api/warehouses/{warehouse['id']}/items/{active_item['id']}", headers=owner
    ).status_code == 404

    result = purge(client, owner, warehouse["id"], active_item["id"])
    assert result.status_code == 200
    assert result.json()["message"] == "Item permanently deleted"
    assert client.get(
        f"/api/warehouses/{warehouse['id']}/items/{active_item['id']}", headers=owner
    ).status_code == 404
    assert purge(client, owner, warehouse["id"], active_item["id"]).status_code == 404

    with Session(engine) as db:
        assert db.get(Item, active_item["id"]) is None
        assert db.get(ItemTombstone, (warehouse["id"], active_item["id"])) is not None
        assert db.get(Item, foreign_item["id"]) is not None

    history = client.get(
        f"/api/warehouses/{warehouse['id']}/activity",
        headers=owner,
        params={"event_group": "trash", "entity_id": active_item["id"]},
    )
    assert history.status_code == 200
    purged = next(event for event in history.json() if event["event_type"] == "item.purged")
    assert purged["entity_label"] == "Taladro"


def test_failed_purge_leaves_the_trashed_item_and_related_rows_unchanged(client, monkeypatch):
    owner = signup_and_login(client, "purge-rollback@example.com")
    warehouse = create_warehouse(client, owner)
    item = create_item(client, owner, warehouse["id"])
    item_id = item["id"]
    assert client.post(
        f"/api/warehouses/{warehouse['id']}/items/{item_id}/favorite",
        json={"is_favorite": True},
        headers=owner,
    ).status_code == 200
    assert client.delete(f"/api/warehouses/{warehouse['id']}/items/{item_id}", headers=owner).status_code == 200

    def fail_activity(*_args, **_kwargs):
        raise HTTPException(status_code=503, detail="Injected failure")

    monkeypatch.setattr(item_endpoints, "record_activity", fail_activity)
    result = purge(client, owner, warehouse["id"], item_id)
    assert result.status_code == 503

    with Session(engine) as db:
        persisted = db.get(Item, item_id)
        assert persisted is not None and persisted.deleted_at is not None
        assert db.get(ItemTombstone, (warehouse["id"], item_id)) is None
        assert db.scalar(
            select(StockMovement.id).where(StockMovement.warehouse_id == warehouse["id"], StockMovement.item_id == item_id)
        ) is not None


def test_purge_unlinks_drafts_cleans_relations_and_preserves_warehouse_history(client):
    owner = signup_and_login(client, "purge-relations@example.com")
    first_warehouse = create_warehouse(client, owner, "First warehouse")
    second_warehouse = create_warehouse(client, owner, "Second warehouse")
    first_item = create_item(client, owner, first_warehouse["id"], "First item")
    second_item = create_item(client, owner, second_warehouse["id"], "Second item")
    user_email = "purge-relations@example.com"
    with Session(engine) as db:
        user_id = db.scalar(select(User.id).where(User.email == user_email))
        first_box_id = db.scalar(select(Item.box_id).where(Item.id == first_item["id"]))
        second_box_id = db.scalar(select(Item.box_id).where(Item.id == second_item["id"]))
        first_batch = IntakeBatch(
            warehouse_id=first_warehouse["id"],
            target_box_id=first_box_id,
            created_by=user_id,
            name="First batch",
        )
        second_batch = IntakeBatch(
            warehouse_id=second_warehouse["id"],
            target_box_id=second_box_id,
            created_by=user_id,
            name="Second batch",
        )
        db.add_all([first_batch, second_batch])
        db.flush()
        first_draft = IntakeDraft(
            warehouse_id=first_warehouse["id"],
            batch_id=first_batch.id,
            photo_url="https://example.com/first-draft.png",
            created_item_id=first_item["id"],
        )
        second_draft = IntakeDraft(
            warehouse_id=second_warehouse["id"],
            batch_id=second_batch.id,
            photo_url="https://example.com/second-draft.png",
            created_item_id=second_item["id"],
        )
        db.add_all([first_draft, second_draft])
        db.commit()
        first_draft_id = first_draft.id
        second_draft_id = second_draft.id

    for warehouse, item in ((first_warehouse, first_item), (second_warehouse, second_item)):
        favorite = client.post(
            f"/api/warehouses/{warehouse['id']}/items/{item['id']}/favorite",
            json={"is_favorite": True},
            headers=owner,
        )
        assert favorite.status_code == 200
        stock = client.post(
            f"/api/warehouses/{warehouse['id']}/items/{item['id']}/stock/adjust",
            json={"delta": 1, "command_id": f"purge-rel-{item['id']}"},
            headers=owner,
        )
        assert stock.status_code == 200

    assert client.delete(
        f"/api/warehouses/{first_warehouse['id']}/items/{first_item['id']}", headers=owner
    ).status_code == 200
    assert purge(client, owner, first_warehouse["id"], first_item["id"]).status_code == 200

    with Session(engine) as db:
        assert db.get(Item, first_item["id"]) is None
        assert db.scalar(select(ItemFavorite.user_id).where(ItemFavorite.item_id == first_item["id"])) is None
        assert db.scalar(select(StockMovement.id).where(StockMovement.item_id == first_item["id"])) is None
        assert db.get(IntakeDraft, first_draft_id).created_item_id is None

        assert db.get(Item, second_item["id"]) is not None
        assert db.scalar(select(ItemFavorite.user_id).where(ItemFavorite.item_id == second_item["id"])) == user_id
        assert db.scalar(
            select(StockMovement.id).where(
                StockMovement.warehouse_id == second_warehouse["id"],
                StockMovement.item_id == second_item["id"],
            )
        ) is not None
        assert db.get(IntakeDraft, second_draft_id).created_item_id == second_item["id"]

        first_history = db.scalars(
            select(ActivityEvent)
            .where(
                ActivityEvent.warehouse_id == first_warehouse["id"],
                ActivityEvent.entity_type == "item",
                ActivityEvent.entity_id == first_item["id"],
            )
        ).all()
        assert {event.event_type for event in first_history} == {
            "item.created",
            "item.deleted",
            "item.purged",
            "stock.adjusted",
        }
        assert all(event.metadata_json["name"] == "First item" for event in first_history)
        assert db.scalar(
            select(ActivityEvent.id).where(
                ActivityEvent.warehouse_id == second_warehouse["id"],
                ActivityEvent.entity_type == "item",
                ActivityEvent.entity_id == second_item["id"],
            )
        ) is not None


def test_purge_rejects_stale_sync_commands_and_keeps_cursor(client):
    owner = signup_and_login(client, "purge-sync@example.com")
    warehouse = create_warehouse(client, owner)
    item = create_item(client, owner, warehouse["id"], "Old offline item")
    item_id = item["id"]
    assert client.delete(f"/api/warehouses/{warehouse['id']}/items/{item_id}", headers=owner).status_code == 200

    conflict_command = {
        "command_id": "stale-conflict",
        "type": "item.update",
        "entity_id": item_id,
        "base_version": 0,
        "payload": {"name": "Should never return"},
    }
    conflict_push = client.post(
        "/api/sync/push",
        headers=owner,
        json={"warehouse_id": warehouse["id"], "device_id": "old-device", "commands": [conflict_command]},
    )
    assert conflict_push.status_code == 200
    assert len(conflict_push.json()["conflicts"]) == 1
    before_purge = client.get(
        "/api/sync/pull", headers=owner, params={"warehouse_id": warehouse["id"], "since_seq": 0}
    ).json()["last_seq"]

    assert purge(client, owner, warehouse["id"], item_id).status_code == 200
    stale_commands = [
        conflict_command,
        {"command_id": "stale-create", "type": "item.create", "entity_id": item_id, "payload": {"id": item_id, "box_id": item["box_id"], "name": "Resurrected"}},
        {"command_id": "stale-update", "type": "item.update", "entity_id": item_id, "payload": {"name": "Changed"}},
        {"command_id": "stale-delete", "type": "item.delete", "entity_id": item_id, "payload": {}},
        {"command_id": "stale-restore", "type": "item.restore", "entity_id": item_id, "payload": {}},
        {"command_id": "stale-favorite", "type": "item.favorite", "entity_id": item_id, "payload": {}},
        {"command_id": "stale-unfavorite", "type": "item.unfavorite", "entity_id": item_id, "payload": {}},
        {"command_id": "stale-stock", "type": "stock.adjust", "entity_id": item_id, "payload": {"delta": 1}},
    ]
    request = {"warehouse_id": warehouse["id"], "device_id": "old-device", "commands": stale_commands}
    pushed = client.post("/api/sync/push", headers=owner, json=request)
    assert pushed.status_code == 200
    assert pushed.json()["applied_command_ids"] == []
    assert pushed.json()["conflicts"] == []
    assert set(pushed.json()["rejected_command_ids"]) == {command["command_id"] for command in stale_commands}
    assert set(pushed.json()["skipped_command_ids"]) == {command["command_id"] for command in stale_commands}

    repeated = client.post("/api/sync/push", headers=owner, json=request)
    assert repeated.status_code == 200
    assert repeated.json()["rejected_command_ids"] == []
    assert set(repeated.json()["skipped_command_ids"]) == {command["command_id"] for command in stale_commands}

    pull = client.get(
        "/api/sync/pull",
        headers=owner,
        params={"warehouse_id": warehouse["id"], "since_seq": before_purge},
    )
    assert pull.status_code == 200
    body = pull.json()
    purge_changes = [change for change in body["changes"] if change["action"] == "purge"]
    assert len(purge_changes) == 1
    assert purge_changes[0]["entity_id"] == item_id
    assert purge_changes[0]["payload"]["name"] == "Old offline item"
    assert body["last_seq"] > before_purge
    assert body["conflicts"] == []
    next_page = client.get(
        "/api/sync/pull",
        headers=owner,
        params={"warehouse_id": warehouse["id"], "since_seq": body["last_seq"]},
    ).json()
    assert next_page["changes"] == []
    assert next_page["last_seq"] == body["last_seq"]

    with Session(engine) as db:
        assert db.get(Item, item_id) is None
        assert db.get(ItemTombstone, (warehouse["id"], item_id)) is not None
        assert db.get(SyncConflict, conflict_push.json()["conflicts"][0]["id"]).status == "resolved"
        assert all(db.get(ProcessedCommand, command["command_id"]) is not None for command in stale_commands)

    resolved = client.post(
        "/api/sync/resolve",
        headers=owner,
        json={
            "warehouse_id": warehouse["id"],
            "conflict_id": conflict_push.json()["conflicts"][0]["id"],
            "resolution": "keep_client",
            "payload": {"name": "Resurrected via conflict"},
        },
    )
    assert resolved.status_code == 200
    assert resolved.json()["conflict"]["status"] == "resolved"
    assert client.get(f"/api/warehouses/{warehouse['id']}/items/{item_id}", headers=owner).status_code == 404


def test_purge_removes_unshared_local_photo_and_leaves_external_or_shared_photos(client, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "media_root", str(tmp_path))
    owner = signup_and_login(client, "purge-photos@example.com")
    warehouse = create_warehouse(client, owner)
    warehouse_id = warehouse["id"]

    local_url = upload_photo(client, owner, warehouse_id)
    local_path = local_photo_path(tmp_path, warehouse_id, local_url)
    item = create_item(client, owner, warehouse_id, "Unshared photo", local_url)
    assert client.delete(f"/api/warehouses/{warehouse_id}/items/{item['id']}", headers=owner).status_code == 200
    assert purge(client, owner, warehouse_id, item["id"]).status_code == 200
    assert not local_path.exists()
    private_path = urlsplit(local_url).path.replace("/media/", "/api/private-media/")
    assert client.get(private_path, headers=owner).status_code == 404

    shared_item_url = upload_photo(client, owner, warehouse_id)
    shared_item_path = local_photo_path(tmp_path, warehouse_id, shared_item_url)
    first = create_item(client, owner, warehouse_id, "First shared item", shared_item_url)
    second = create_item(client, owner, warehouse_id, "Second shared item", shared_item_url)
    assert client.delete(f"/api/warehouses/{warehouse_id}/items/{first['id']}", headers=owner).status_code == 200
    assert purge(client, owner, warehouse_id, first["id"]).status_code == 200
    assert shared_item_path.exists()
    assert client.get(f"/api/warehouses/{warehouse_id}/items/{second['id']}", headers=owner).status_code == 200

    draft_url = upload_photo(client, owner, warehouse_id)
    draft_path = local_photo_path(tmp_path, warehouse_id, draft_url)
    drafted_item = create_item(client, owner, warehouse_id, "Draft shared photo", draft_url)
    with Session(engine) as db:
        user_id = db.scalar(select(User.id).where(User.email == "purge-photos@example.com"))
        box_id = db.scalar(select(Item.box_id).where(Item.id == drafted_item["id"]))
        batch = IntakeBatch(warehouse_id=warehouse_id, target_box_id=box_id, created_by=user_id, name="Photo draft")
        db.add(batch)
        db.flush()
        db.add(IntakeDraft(warehouse_id=warehouse_id, batch_id=batch.id, photo_url=draft_url, created_item_id=drafted_item["id"]))
        db.commit()
    assert client.delete(f"/api/warehouses/{warehouse_id}/items/{drafted_item['id']}", headers=owner).status_code == 200
    assert purge(client, owner, warehouse_id, drafted_item["id"]).status_code == 200
    assert draft_path.exists()

    outside = tmp_path / warehouse_id / "external-photo.png"
    outside.write_bytes(b"external-owner-file")
    external_url = f"https://example.com/media/{warehouse_id}/external-photo.png"
    external = create_item(client, owner, warehouse_id, "External photo", external_url)
    assert client.delete(f"/api/warehouses/{warehouse_id}/items/{external['id']}", headers=owner).status_code == 200
    assert purge(client, owner, warehouse_id, external["id"]).status_code == 200
    assert outside.read_bytes() == b"external-owner-file"


def test_photo_quarantine_restores_on_rollback_and_recovery_finishes_interrupted_cleanup(
    client, tmp_path, monkeypatch
):
    monkeypatch.setattr(settings, "media_root", str(tmp_path))
    owner = signup_and_login(client, "purge-photo-recovery@example.com")
    warehouse = create_warehouse(client, owner)
    warehouse_id = warehouse["id"]
    photo_url = upload_photo(client, owner, warehouse_id)
    photo_path = local_photo_path(tmp_path, warehouse_id, photo_url)
    item = create_item(client, owner, warehouse_id, "Rollback photo", photo_url)
    assert client.delete(f"/api/warehouses/{warehouse_id}/items/{item['id']}", headers=owner).status_code == 200

    original_record_activity = item_endpoints.record_activity

    def fail_activity(*_args, **_kwargs):
        raise HTTPException(status_code=503, detail="Injected failure")

    monkeypatch.setattr(item_endpoints, "record_activity", fail_activity)
    assert purge(client, owner, warehouse_id, item["id"]).status_code == 503
    assert photo_path.exists()
    assert client.get(urlsplit(photo_url).path.replace("/media/", "/api/private-media/"), headers=owner).status_code == 200
    with Session(engine) as db:
        assert db.get(Item, item["id"]) is not None
        assert db.get(ItemTombstone, (warehouse_id, item["id"])) is None

    monkeypatch.setattr(item_endpoints, "record_activity", original_record_activity)
    interrupted_url = upload_photo(client, owner, warehouse_id)
    interrupted_path = local_photo_path(tmp_path, warehouse_id, interrupted_url)
    interrupted_item = create_item(client, owner, warehouse_id, "Interrupted photo", interrupted_url)
    operation_dir = tmp_path / warehouse_id / ".purge" / interrupted_item["id"] / "rollback-operation"
    quarantined_path = operation_dir / interrupted_path.name
    quarantined_path.parent.mkdir(parents=True)
    interrupted_path.replace(quarantined_path)
    with Session(engine) as db:
        recover_quarantined_item_photos(db, tmp_path)
    assert interrupted_path.exists()
    assert not (tmp_path / warehouse_id / ".purge").exists()

    committed_url = upload_photo(client, owner, warehouse_id)
    committed_path = local_photo_path(tmp_path, warehouse_id, committed_url)
    committed_item = create_item(client, owner, warehouse_id, "Committed photo", committed_url)
    assert client.delete(f"/api/warehouses/{warehouse_id}/items/{committed_item['id']}", headers=owner).status_code == 200
    retained_quarantine_paths: list[Path] = []

    def leave_quarantine(photo):
        retained_quarantine_paths.append(photo.quarantine_path)
        return False

    monkeypatch.setattr(item_endpoints, "discard_quarantined_photo", leave_quarantine)
    assert purge(client, owner, warehouse_id, committed_item["id"]).status_code == 200
    assert not committed_path.exists()
    assert retained_quarantine_paths and retained_quarantine_paths[0].exists()
    with Session(engine) as db:
        recover_quarantined_item_photos(db, tmp_path)
        assert db.get(ItemTombstone, (warehouse_id, committed_item["id"])) is not None
    assert not retained_quarantine_paths[0].exists()
    assert not (tmp_path / warehouse_id / ".purge").exists()


def test_filesystem_failure_during_photo_quarantine_preserves_database_and_source(client, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "media_root", str(tmp_path))
    owner = signup_and_login(client, "purge-photo-failure@example.com")
    warehouse = create_warehouse(client, owner)
    warehouse_id = warehouse["id"]
    photo_url = upload_photo(client, owner, warehouse_id)
    photo_path = local_photo_path(tmp_path, warehouse_id, photo_url)
    item = create_item(client, owner, warehouse_id, "Photo failure", photo_url)
    assert client.delete(f"/api/warehouses/{warehouse_id}/items/{item['id']}", headers=owner).status_code == 200
    from app.services import item_media

    def fail_replace(_source, _destination):
        raise OSError("Injected filesystem failure")

    monkeypatch.setattr(item_media.os, "replace", fail_replace)
    with pytest.raises(OSError, match="Injected filesystem failure"):
        purge(client, owner, warehouse_id, item["id"])
    assert photo_path.exists()
    with Session(engine) as db:
        persisted = db.get(Item, item["id"])
        assert persisted is not None and persisted.deleted_at is not None
        assert db.get(ItemTombstone, (warehouse_id, item["id"])) is None
