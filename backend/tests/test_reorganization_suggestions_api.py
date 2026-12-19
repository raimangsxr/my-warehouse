from datetime import UTC, datetime

from sqlalchemy.orm import Session
from test_warehouse_roles import create_warehouse, invite_and_accept, signup_and_login

from app.db.session import engine
from app.models.box import Box
from app.models.item import Item
from app.models.medication_box import MedicationBox
from app.models.reorganization import ReorganizationPlan


def _create_box(client, warehouse_id, headers, name, *, kind="normal"):
    response = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": name, "kind": kind},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def _seed_related_pair(warehouse_id, box_ids, prefix):
    related_ids = [f"{prefix}-related-{index}" for index in range(2)]
    with Session(bind=engine) as db:
        for index, item_id in enumerate(related_ids):
            db.add(
                Item(
                    id=item_id,
                    warehouse_id=warehouse_id,
                    box_id=box_ids[index],
                    name="Pintura brocha",
                    description=None,
                    aliases=[],
                    tags=[],
                )
            )
        for index in range(18):
            db.add(
                Item(
                    id=f"{prefix}-filler-{index}",
                    warehouse_id=warehouse_id,
                    box_id=box_ids[index % len(box_ids)],
                    name=f"Artículo exclusivo {prefix} {index}",
                    description=None,
                    aliases=[],
                    tags=[],
                )
            )
        db.commit()
    return set(related_ids)


def _seed_excluded_items(warehouse_id, admin_user_id, normal_box_id, prefix):
    medication_box_id = f"{prefix}-medication-box"
    deleted_box_id = f"{prefix}-deleted-box"
    medication_item_id = f"{prefix}-medication-item"
    associated_medication_item_id = f"{prefix}-associated-medication-item"
    deleted_item_id = f"{prefix}-deleted-item"
    with Session(bind=engine) as db:
        db.add_all(
            [
                Box(
                    id=medication_box_id,
                    warehouse_id=warehouse_id,
                    name=f"{prefix} medication",
                    qr_token=f"{prefix}-medication-qr",
                    short_code=f"{prefix[:4]}M",
                    kind="medication",
                ),
                Box(
                    id=deleted_box_id,
                    warehouse_id=warehouse_id,
                    name=f"{prefix} deleted",
                    qr_token=f"{prefix}-deleted-qr",
                    short_code=f"{prefix[:4]}D",
                    deleted_at=datetime.now(UTC),
                ),
            ]
        )
        db.flush()
        db.add_all(
            [
                Item(
                    id=medication_item_id,
                    warehouse_id=warehouse_id,
                    box_id=medication_box_id,
                    name="Pintura brocha",
                    aliases=[],
                    tags=[],
                ),
                Item(
                    id=associated_medication_item_id,
                    warehouse_id=warehouse_id,
                    box_id=normal_box_id,
                    name="Pintura brocha",
                    aliases=[],
                    tags=[],
                ),
                Item(
                    id=deleted_item_id,
                    warehouse_id=warehouse_id,
                    box_id=deleted_box_id,
                    name="Pintura brocha",
                    aliases=[],
                    tags=[],
                ),
            ]
        )
        db.flush()
        db.add(
            MedicationBox(
                id=f"{prefix}-medication-record",
                warehouse_id=warehouse_id,
                item_id=associated_medication_item_id,
                expiry_month=12,
                expiry_year=2027,
                content_level="poco",
                create_command_id=f"{prefix}-medication-command",
                created_by=admin_user_id,
            )
        )
        db.commit()
    return {medication_item_id, associated_medication_item_id, deleted_item_id}


def _suggestion_plan_request(client, warehouse_id, headers, destination_box_id):
    response = client.get(
        f"/api/warehouses/{warehouse_id}/reorganization/suggestions",
        headers=headers,
    )
    assert response.status_code == 200, response.text
    suggestion = response.json()["suggestions"][0]
    return {
        "request_id": "suggestion-request-123",
        "source": "suggestion",
        "suggestion_id": suggestion["id"],
        "destination_box_id": destination_box_id,
        "items": [
            {"item_id": item["id"], "box_id": item["box"]["id"], "version": item["version"]}
            for item in suggestion["items"]
        ],
    }


def test_suggestions_require_administrator_and_are_isolated_by_warehouse(client):
    owner = signup_and_login(client, "suggestions-owner@example.com")
    contributor = signup_and_login(client, "suggestions-contributor@example.com")
    other_owner = signup_and_login(client, "suggestions-other-owner@example.com")
    warehouse = create_warehouse(client, owner, "Suggestion warehouse")
    other_warehouse = create_warehouse(client, other_owner, "Other suggestion warehouse")
    warehouse_id = warehouse["id"]
    other_warehouse_id = other_warehouse["id"]

    invite_and_accept(
        client,
        warehouse_id,
        owner,
        contributor,
        "suggestions-contributor@example.com",
        role="contributor",
    )
    own_boxes = [
        _create_box(client, warehouse_id, owner, "Caja pintura"),
        _create_box(client, warehouse_id, owner, "Caja brochas"),
    ]
    other_boxes = [
        _create_box(client, other_warehouse_id, other_owner, "Other paint"),
        _create_box(client, other_warehouse_id, other_owner, "Other brushes"),
    ]
    own_item_ids = _seed_related_pair(
        warehouse_id, [box["id"] for box in own_boxes], "own"
    )
    other_item_ids = _seed_related_pair(
        other_warehouse_id, [box["id"] for box in other_boxes], "other"
    )
    excluded_item_ids = _seed_excluded_items(
        warehouse_id, warehouse["created_by"], own_boxes[0]["id"], "own"
    )

    url = f"/api/warehouses/{warehouse_id}/reorganization/suggestions"
    denied = client.get(url, headers=contributor)
    assert denied.status_code == 403
    assert "Administrator" in denied.json()["detail"]

    own_response = client.get(url, headers=owner)
    assert own_response.status_code == 200, own_response.text
    assert own_response.headers["cache-control"] == "private, no-store"
    own_payload = own_response.json()
    assert own_payload["vocabulary_version"] == "1"
    assert len(own_payload["suggestions"]) == 1
    own_suggestion = own_payload["suggestions"][0]
    own_suggestion_ids = {item["id"] for item in own_suggestion["items"]}
    assert own_suggestion_ids == own_item_ids
    assert not own_suggestion_ids.intersection(other_item_ids | excluded_item_ids)
    assert own_suggestion["confidence"] == "Alta"
    assert own_suggestion["transfers"] == 1
    assert own_suggestion["boxes_to_open"] == 1
    assert own_suggestion["destination_box"]["kind"] == "normal"
    assert own_suggestion["destination_box"]["is_inbound"] is False
    assert any("Tarea relacionada: pintura" in reason for reason in own_suggestion["reasons"])

    other_response = client.get(
        f"/api/warehouses/{other_warehouse_id}/reorganization/suggestions",
        headers=other_owner,
    )
    assert other_response.status_code == 200, other_response.text
    other_suggestion_ids = {
        item["id"]
        for suggestion in other_response.json()["suggestions"]
        for item in suggestion["items"]
    }
    assert other_suggestion_ids == other_item_ids
    assert not other_suggestion_ids.intersection(own_item_ids | excluded_item_ids)

    cross_warehouse = client.get(
        f"/api/warehouses/{other_warehouse_id}/reorganization/suggestions",
        headers=owner,
    )
    assert cross_warehouse.status_code == 403


def test_accept_suggestion_creates_pending_steps_without_moving_items(client):
    owner = signup_and_login(client, "suggestions-accept@example.com")
    warehouse = create_warehouse(client, owner, "Suggestion acceptance")
    warehouse_id = warehouse["id"]
    boxes = [
        _create_box(client, warehouse_id, owner, name)
        for name in ("Pintura", "Brochas", "Destino elegido")
    ]
    item_ids = _seed_related_pair(
        warehouse_id, [boxes[0]["id"], boxes[1]["id"]], "accept"
    )
    payload = _suggestion_plan_request(client, warehouse_id, owner, boxes[2]["id"])

    accepted = client.post(
        f"/api/warehouses/{warehouse_id}/reorganization/plans",
        json=payload,
        headers=owner,
    )
    assert accepted.status_code == 201, accepted.text
    plan = accepted.json()
    assert plan["destination_box"]["id"] == boxes[2]["id"]
    assert {step["item_id"] for step in plan["steps"]} == item_ids
    assert all(step["status"] == "pending" for step in plan["steps"])
    assert plan["summary"]["moved_items"] == 0

    with Session(bind=engine) as db:
        stored_items = {item.id: item for item in db.query(Item).filter(Item.id.in_(item_ids))}
        assert set(stored_items) == item_ids
        for selection in payload["items"]:
            item = stored_items[selection["item_id"]]
            assert item.box_id == selection["box_id"]
            assert item.version == selection["version"]

    repeated = client.post(
        f"/api/warehouses/{warehouse_id}/reorganization/plans",
        json=payload,
        headers=owner,
    )
    assert repeated.status_code == 201
    assert repeated.json()["id"] == plan["id"]

    active_conflict = client.post(
        f"/api/warehouses/{warehouse_id}/reorganization/plans",
        json={**payload, "request_id": "another-request-456"},
        headers=owner,
    )
    assert active_conflict.status_code == 409
    assert active_conflict.json()["detail"]["code"] == "active_plan_exists"
    assert active_conflict.json()["detail"]["plan_id"] == plan["id"]


def test_accept_suggestion_returns_updated_suggestions_when_inventory_changed(client):
    owner = signup_and_login(client, "suggestions-stale@example.com")
    warehouse = create_warehouse(client, owner, "Stale suggestion")
    warehouse_id = warehouse["id"]
    boxes = [
        _create_box(client, warehouse_id, owner, name)
        for name in ("Pintura", "Brochas", "Otra caja")
    ]
    _seed_related_pair(warehouse_id, [boxes[0]["id"], boxes[1]["id"]], "stale")
    payload = _suggestion_plan_request(client, warehouse_id, owner, boxes[2]["id"])
    changed_id = payload["items"][0]["item_id"]

    with Session(bind=engine) as db:
        item = db.get(Item, changed_id)
        assert item is not None
        item.box_id = boxes[2]["id"]
        item.version += 1
        db.commit()

    rejected = client.post(
        f"/api/warehouses/{warehouse_id}/reorganization/plans",
        json=payload,
        headers=owner,
    )
    assert rejected.status_code == 409
    detail = rejected.json()["detail"]
    assert detail["code"] == "suggestion_changed"
    updated = detail["suggestions"]["suggestions"]
    assert len(updated) == 1
    changed = next(
        item
        for item in updated[0]["items"]
        if item["id"] == changed_id
    )
    assert changed["box"]["id"] == boxes[2]["id"]
    assert changed["version"] == 2

    with Session(bind=engine) as db:
        assert db.query(ReorganizationPlan).filter_by(warehouse_id=warehouse_id).count() == 0
        item = db.get(Item, changed_id)
        assert item is not None
        assert item.box_id == boxes[2]["id"]
        assert item.version == 2
