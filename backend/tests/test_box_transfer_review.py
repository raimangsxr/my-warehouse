from datetime import UTC, datetime

from sqlalchemy import select
from sqlalchemy.orm import Session
from test_warehouse_roles import create_warehouse, invite_and_accept, signup_and_login

from app.db.session import engine
from app.models.box import Box
from app.models.box_transfer import BoxTransfer, TransferredEntityMarker
from app.models.intake_batch import IntakeBatch
from app.models.intake_draft import IntakeDraft
from app.models.item import Item
from app.models.reorganization import ReorganizationPlan
from app.models.sync_conflict import SyncConflict


def create_box(client, warehouse_id, headers, name, parent_box_id=None):
    response = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": name, "parent_box_id": parent_box_id},
        headers=headers,
    )
    assert response.status_code == 201
    return response.json()


def review(client, warehouse_id, box_id, headers, destination_id, pending_commands=None):
    return client.post(
        f"/api/warehouses/{warehouse_id}/boxes/{box_id}/transfer-review",
        json={
            "destination_warehouse_id": destination_id,
            "pending_commands": pending_commands or [],
        },
        headers=headers,
    )


def test_review_reports_subtree_counts_duplicates_intake_and_pending_commands(client):
    admin = signup_and_login(client, "transfer-review-admin@example.com")
    origin = create_warehouse(client, admin, "Review origin")
    destination = create_warehouse(client, admin, "Review destination")
    root = create_box(client, origin["id"], admin, "Herramientas")
    child = create_box(client, origin["id"], admin, "Taladro", root["id"])
    create_box(client, destination["id"], admin, "Herramientas")
    item_response = client.post(
        f"/api/warehouses/{origin['id']}/items",
        json={"box_id": child["id"], "name": "Taladro", "photo_url": "https://example.test/drill.jpg"},
        headers=admin,
    )
    assert item_response.status_code == 201

    with Session(bind=engine) as db:
        item = db.get(Item, item_response.json()["id"])
        assert item is not None
        item.deleted_at = datetime.now(UTC).replace(tzinfo=None)
        batch = IntakeBatch(
            warehouse_id=origin["id"],
            target_box_id=child["id"],
            created_by=origin["created_by"],
            name="Borrador pendiente",
        )
        db.add(batch)
        db.flush()
        db.add(
            IntakeDraft(
                warehouse_id=origin["id"],
                batch_id=batch.id,
                photo_url=f"/media/{origin['id']}/intake/{batch.id}/draft.jpg",
                status="review",
                name="Llave",
            )
        )
        db.commit()

    response = review(client, origin["id"], root["id"], admin, destination["id"])
    assert response.status_code == 200
    result = response.json()
    assert result["box_count"] == 2
    assert result["item_count"] == 1
    assert result["deleted_item_count"] == 1
    assert result["photo_count"] == 1
    assert result["duplicate_top_level_names"] == ["Herramientas"]
    assert result["intake_batch_count"] == 1
    assert result["unsaved_draft_count"] == 1
    assert result["arrival_parent_box_id"] is None
    assert result["blockers"] == []
    assert result["blocked"] is False
    assert len(result["fingerprint"]) == 64

    pending = review(
        client,
        origin["id"],
        root["id"],
        admin,
        destination["id"],
        pending_commands=[
            {"entity_ids": [item_response.json()["id"], child["id"]]},
            {"entity_ids": [child["id"]]},
        ],
    )
    assert pending.status_code == 200
    assert pending.json()["pending_offline_command_count"] == 2
    assert pending.json()["blocked"] is True
    assert pending.json()["blockers"][0]["code"] == "pending_offline_commands"

    with Session(bind=engine) as db:
        draft = db.query(IntakeDraft).filter(IntakeDraft.warehouse_id == origin["id"]).one()
        draft.status = "processing"
        db.commit()
    processing = review(client, origin["id"], root["id"], admin, destination["id"])
    assert processing.status_code == 200, processing.text
    assert any(blocker["code"] == "intake_processing" for blocker in processing.json()["blockers"])


def test_push_turns_commands_for_transferred_items_into_discard_only_conflicts(client):
    admin = signup_and_login(client, "transfer-sync-admin@example.com")
    origin = create_warehouse(client, admin, "Sync origin")
    destination = create_warehouse(client, admin, "Sync destination")
    root = create_box(client, origin["id"], admin, "Transferred box")
    item = client.post(
        f"/api/warehouses/{origin['id']}/items",
        json={"box_id": root["id"], "name": "Transferred item"},
        headers=admin,
    ).json()
    with Session(bind=engine) as db:
        transferred_item = db.get(Item, item["id"])
        assert transferred_item is not None
        transferred_item.warehouse_id = destination["id"]
        transferred_box = db.get(Box, root["id"])
        assert transferred_box is not None
        transferred_box.warehouse_id = destination["id"]
        db.add(
            TransferredEntityMarker(
                warehouse_id=origin["id"],
                entity_type="item",
                entity_id=item["id"],
                entity_name="Transferred item",
            )
        )
        db.commit()

    command = {
        "command_id": "late-transfer-command",
        "type": "item.favorite",
        "entity_id": item["id"],
        "payload": {},
    }
    pushed = client.post(
        "/api/sync/push",
        headers=admin,
        json={"warehouse_id": origin["id"], "device_id": "device-transfer", "commands": [command]},
    )
    assert pushed.status_code == 200
    conflict = pushed.json()["conflicts"][0]
    assert conflict["reason"] == "transferred"
    assert conflict["status"] == "open"

    keep_client = client.post(
        "/api/sync/resolve",
        headers=admin,
        json={"warehouse_id": origin["id"], "conflict_id": conflict["id"], "resolution": "keep_client"},
    )
    assert keep_client.status_code == 409
    with Session(bind=engine) as db:
        stored_conflict = db.get(SyncConflict, conflict["id"])
        assert stored_conflict is not None
        assert stored_conflict.status == "open"
        assert db.scalar(
            select(Item).where(Item.id == item["id"], Item.warehouse_id == origin["id"])
        ) is None

    discarded = client.post(
        "/api/sync/resolve",
        headers=admin,
        json={"warehouse_id": origin["id"], "conflict_id": conflict["id"], "resolution": "keep_server"},
    )
    assert discarded.status_code == 200
    assert discarded.json()["conflict"]["status"] == "resolved"


def test_review_blocks_protected_inbound_and_active_reorganization(client):
    admin = signup_and_login(client, "transfer-review-blockers@example.com")
    origin = create_warehouse(client, admin, "Blocker origin")
    destination = create_warehouse(client, admin, "Blocker destination")
    tree = client.get(f"/api/warehouses/{origin['id']}/boxes/tree", headers=admin).json()
    inbound_id = next(node["box"]["id"] for node in tree if node["box"]["is_inbound"])

    inbound_review = review(client, origin["id"], inbound_id, admin, destination["id"])
    assert inbound_review.status_code == 200
    assert inbound_review.json()["blocked"] is True
    assert inbound_review.json()["blockers"][0]["code"] == "protected_inbound_box"

    root = create_box(client, origin["id"], admin, "Organizar")
    with Session(bind=engine) as db:
        db.add(
            ReorganizationPlan(
                warehouse_id=origin["id"],
                request_id="transfer-review-plan",
                source_box_id=root["id"],
                destination_box_id=inbound_id,
                created_by=origin["created_by"],
                status="active",
            )
        )
        db.commit()

    plan_review = review(client, origin["id"], root["id"], admin, destination["id"])
    assert plan_review.status_code == 200
    blocker = plan_review.json()["blockers"][0]
    assert blocker["code"] == "active_reorganization"
    assert blocker["plan_id"]


def test_review_blocks_overlapping_transfer(client):
    admin = signup_and_login(client, "transfer-review-overlap@example.com")
    origin = create_warehouse(client, admin, "Overlap origin")
    destination = create_warehouse(client, admin, "Overlap destination")
    root = create_box(client, origin["id"], admin, "Root")
    child = create_box(client, origin["id"], admin, "Child", root["id"])
    with Session(bind=engine) as db:
        db.add(
            BoxTransfer(
                origin_warehouse_id=origin["id"],
                destination_warehouse_id=destination["id"],
                root_box_id=child["id"],
                requested_by_user_id=origin["created_by"],
                idempotency_key_hash="f" * 64,
                review_fingerprint="e" * 64,
                status="preparing",
            )
        )
        db.commit()

    response = review(client, origin["id"], root["id"], admin, destination["id"])
    assert response.status_code == 200
    assert response.json()["blockers"][0]["code"] == "overlapping_transfer"


def test_transfer_progress_requires_current_membership_and_hides_unknown_destination(client):
    origin_admin = signup_and_login(client, "transfer-progress-origin@example.com")
    destination_admin = signup_and_login(client, "transfer-progress-destination@example.com")
    outsider = signup_and_login(client, "transfer-progress-outsider@example.com")
    origin = create_warehouse(client, origin_admin, "Progress origin")
    destination = create_warehouse(client, destination_admin, "Progress destination")
    root = create_box(client, origin["id"], origin_admin, "Incoming tools")
    with Session(bind=engine) as db:
        transfer = BoxTransfer(
            origin_warehouse_id=origin["id"],
            destination_warehouse_id=destination["id"],
            root_box_id=root["id"],
            root_box_name=root["name"],
            requested_by_user_id=origin["created_by"],
            idempotency_key_hash="a" * 64,
            review_fingerprint="b" * 64,
            status="preparing",
            total_boxes=2,
            prepared_boxes=1,
        )
        db.add(transfer)
        db.commit()
        transfer_id = transfer.id

    origin_progress = client.get(
        f"/api/warehouses/{origin['id']}/transfers/{transfer_id}", headers=origin_admin,
    )
    assert origin_progress.status_code == 200
    assert origin_progress.json()["root_box_name"] == "Incoming tools"
    assert origin_progress.json()["destination_warehouse_id"] is None
    assert origin_progress.json()["prepared_boxes"] == 1
    origin_list = client.get(f"/api/warehouses/{origin['id']}/transfers", headers=origin_admin)
    assert origin_list.status_code == 200
    assert origin_list.json()[0]["id"] == transfer_id
    assert origin_list.json()[0]["destination_warehouse_id"] is None

    destination_progress = client.get(
        f"/api/warehouses/{destination['id']}/transfers/{transfer_id}", headers=destination_admin,
    )
    assert destination_progress.status_code == 200
    assert destination_progress.json()["destination_warehouse_id"] == destination["id"]
    assert client.get(
        f"/api/warehouses/{origin['id']}/transfers/{transfer_id}", headers=outsider,
    ).status_code == 403
    assert client.get(
        f"/api/warehouses/{destination['id']}/transfers/{transfer_id}", headers=origin_admin,
    ).status_code == 403


def test_review_requires_administrator_in_both_warehouses_without_revealing_box(client):
    origin_admin = signup_and_login(client, "transfer-review-origin@example.com")
    destination_owner = signup_and_login(client, "transfer-review-destination@example.com")
    origin_contributor = signup_and_login(client, "transfer-review-contributor@example.com")
    origin = create_warehouse(client, origin_admin, "Permissions origin")
    destination = create_warehouse(client, destination_owner, "Permissions destination")
    box = create_box(client, origin["id"], origin_admin, "Private box name")
    invite_and_accept(
        client,
        origin["id"],
        origin_admin,
        origin_contributor,
        "transfer-review-contributor@example.com",
    )
    invite_and_accept(
        client,
        destination["id"],
        destination_owner,
        origin_admin,
        "transfer-review-origin@example.com",
        role="contributor",
    )

    denied_at_origin = review(
        client, origin["id"], box["id"], origin_contributor, destination["id"]
    )
    assert denied_at_origin.status_code == 403
    assert "Private box name" not in denied_at_origin.text

    denied_at_destination = review(
        client, origin["id"], box["id"], origin_admin, destination["id"]
    )
    assert denied_at_destination.status_code == 403
    assert "Private box name" not in denied_at_destination.text


def test_intake_batch_cannot_start_processing_during_transfer(client):
    admin = signup_and_login(client, "transfer-intake-processing@example.com")
    origin = create_warehouse(client, admin, "Intake transfer origin")
    destination = create_warehouse(client, admin, "Intake transfer destination")
    root = create_box(client, origin["id"], admin, "Processing root")
    batch_response = client.post(
        f"/api/warehouses/{origin['id']}/intake/batches",
        json={"target_box_id": root["id"], "name": "Pending photos"},
        headers=admin,
    )
    assert batch_response.status_code == 201, batch_response.text
    batch_id = batch_response.json()["batch"]["id"]

    with Session(bind=engine) as db:
        db.add(
            IntakeDraft(
                warehouse_id=origin["id"],
                batch_id=batch_id,
                photo_url=f"/media/{origin['id']}/intake/{batch_id}/pending.png",
                status="uploaded",
            )
        )
        db.add(
            BoxTransfer(
                origin_warehouse_id=origin["id"],
                destination_warehouse_id=destination["id"],
                root_box_id=root["id"],
                root_box_name=root["name"],
                requested_by_user_id=origin["created_by"],
                idempotency_key_hash="1" * 64,
                review_fingerprint="2" * 64,
                status="queued",
            )
        )
        db.commit()

    response = client.post(
        f"/api/warehouses/{origin['id']}/intake/batches/{batch_id}/start",
        json={},
        headers=admin,
    )
    assert response.status_code == 409
    assert "traslado" in response.json()["detail"].lower()
    with Session(bind=engine) as db:
        batch = db.get(IntakeBatch, batch_id)
        draft = db.scalar(select(IntakeDraft).where(IntakeDraft.batch_id == batch_id))
        assert batch is not None and batch.status == "drafting"
        assert draft is not None and draft.status == "uploaded"
