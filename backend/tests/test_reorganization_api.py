import pytest
from sqlalchemy import func, select
from sqlalchemy.orm import Session
from test_warehouse_roles import create_warehouse, invite_and_accept, signup_and_login

from app.api.v1.endpoints import reorganization as reorganization_endpoint
from app.db.session import engine
from app.models.activity_event import ActivityEvent
from app.models.box import Box
from app.models.change_log import ChangeLog
from app.models.reorganization import ReorganizationPlan, ReorganizationStep
from app.services import item_movement as item_movement_service


def create_box(client, warehouse_id, headers, name):
    response = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": name},
        headers=headers,
    )
    assert response.status_code == 201
    return response.json()


def create_item(client, warehouse_id, headers, box_id, name):
    response = client.post(
        f"/api/warehouses/{warehouse_id}/items",
        json={"box_id": box_id, "name": name},
        headers=headers,
    )
    assert response.status_code == 201
    return response.json()


def seed_plan(warehouse_id, created_by, source_box_id, destination_box_id):
    with Session(bind=engine) as db:
        plan = ReorganizationPlan(
            warehouse_id=warehouse_id,
            request_id="seed-request-123456",
            source_box_id=source_box_id,
            destination_box_id=destination_box_id,
            created_by=created_by,
        )
        db.add(plan)
        db.commit()
        return plan.id


def test_plan_queries_and_cancellation_recheck_administrator_membership(client):
    owner = signup_and_login(client, "reorg-owner@example.com")
    contributor = signup_and_login(client, "reorg-contributor@example.com")
    continuing_admin = signup_and_login(client, "reorg-continuing-admin@example.com")
    removed_admin = signup_and_login(client, "reorg-removed-admin@example.com")
    other_owner = signup_and_login(client, "reorg-other-owner@example.com")
    other_warehouse_admin = signup_and_login(client, "reorg-other-warehouse-admin@example.com")

    warehouse = create_warehouse(client, owner, "Reorganization")
    warehouse_id = warehouse["id"]
    invite_and_accept(client, warehouse_id, owner, contributor, "reorg-contributor@example.com")
    invite_and_accept(
        client,
        warehouse_id,
        owner,
        continuing_admin,
        "reorg-continuing-admin@example.com",
        role="administrator",
    )
    invite_and_accept(
        client,
        warehouse_id,
        owner,
        removed_admin,
        "reorg-removed-admin@example.com",
        role="administrator",
    )
    source = create_box(client, warehouse_id, owner, "Origen")
    destination = create_box(client, warehouse_id, owner, "Destino")
    plan_id = seed_plan(warehouse_id, warehouse["created_by"], source["id"], destination["id"])

    active_url = f"/api/warehouses/{warehouse_id}/reorganization/active"
    plan_url = f"/api/warehouses/{warehouse_id}/reorganization/plans/{plan_id}"
    assert client.get(active_url, headers=contributor).status_code == 403
    assert client.post(f"{plan_url}/cancel", headers=contributor).status_code == 403

    continued = client.get(active_url, headers=continuing_admin)
    assert continued.status_code == 200
    assert continued.json()["id"] == plan_id
    assert continued.json()["status"] == "active"

    other_warehouse = create_warehouse(client, other_owner, "Other warehouse")
    invite_and_accept(
        client,
        other_warehouse["id"],
        other_owner,
        other_warehouse_admin,
        "reorg-other-warehouse-admin@example.com",
        role="administrator",
    )
    cross_warehouse = client.get(
        f"/api/warehouses/{other_warehouse['id']}/reorganization/plans/{plan_id}",
        headers=other_warehouse_admin,
    )
    assert cross_warehouse.status_code == 404

    members = client.get(f"/api/warehouses/{warehouse_id}/members", headers=owner).json()
    demoted_id = next(
        member["user_id"] for member in members if member["email"] == "reorg-continuing-admin@example.com"
    )
    assert client.patch(
        f"/api/warehouses/{warehouse_id}/members/{demoted_id}",
        json={"role": "contributor"},
        headers=owner,
    ).status_code == 200
    assert client.get(plan_url, headers=continuing_admin).status_code == 403

    removed_id = next(
        member["user_id"] for member in members if member["email"] == "reorg-removed-admin@example.com"
    )
    assert client.delete(
        f"/api/warehouses/{warehouse_id}/members/{removed_id}",
        headers=owner,
    ).status_code == 200
    assert client.get(active_url, headers=removed_admin).status_code == 403

    cancelled = client.post(f"{plan_url}/cancel", headers=owner)
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"
    assert client.get(active_url, headers=owner).json() is None
    assert client.get(f"/api/warehouses/{warehouse_id}/boxes/{destination['id']}", headers=owner).status_code == 200


def test_division_is_idempotent_creates_a_sibling_and_keeps_items_in_place(client):
    owner = signup_and_login(client, "reorg-division@example.com")
    warehouse = create_warehouse(client, owner, "Division warehouse")
    warehouse_id = warehouse["id"]
    parent = create_box(client, warehouse_id, owner, "Estantería")
    source_response = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": "Caja original", "parent_box_id": parent["id"]},
        headers=owner,
    )
    assert source_response.status_code == 201
    source = source_response.json()
    child_response = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": "Subcaja", "parent_box_id": source["id"]},
        headers=owner,
    )
    assert child_response.status_code == 201
    direct_item = create_item(client, warehouse_id, owner, source["id"], "Taladro")
    nested_item = create_item(client, warehouse_id, owner, child_response.json()["id"], "Brocas")

    request = {
        "request_id": "division-request-123",
        "source_box_id": source["id"],
        "name": "Caja herramientas",
        "physical_location": "Estante inferior",
        "item_ids": [direct_item["id"]],
    }
    url = f"/api/warehouses/{warehouse_id}/reorganization/divisions"
    created = client.post(url, json=request, headers=owner)
    assert created.status_code == 201, created.text
    plan = created.json()
    destination = plan["destination_box"]
    assert destination["name"] == "Caja herramientas"
    assert destination["path_ids"] == [parent["id"], destination["id"]]
    assert destination["kind"] == "normal"
    assert destination["is_inbound"] is False
    assert destination["short_code"]
    destination_detail = client.get(
        f"/api/warehouses/{warehouse_id}/boxes/{destination['id']}", headers=owner
    ).json()
    assert destination_detail["qr_token"]
    assert destination_detail["parent_box_id"] == parent["id"]
    assert plan["source_box"]["id"] == source["id"]
    assert [step["item_id"] for step in plan["steps"]] == [direct_item["id"]]
    assert plan["steps"][0]["status"] == "pending"
    assert client.get(
        f"/api/warehouses/{warehouse_id}/items/{direct_item['id']}", headers=owner
    ).json()["box_id"] == source["id"]
    assert client.get(
        f"/api/warehouses/{warehouse_id}/items/{nested_item['id']}", headers=owner
    ).json()["box_id"] == child_response.json()["id"]

    repeated = client.post(url, json=request, headers=owner)
    assert repeated.status_code == 201
    assert repeated.json()["id"] == plan["id"]
    assert repeated.json()["destination_box"]["id"] == destination["id"]

    second_request = {**request, "request_id": "division-request-456"}
    second = client.post(url, json=second_request, headers=owner)
    assert second.status_code == 409
    assert "Continúala o cancélala" in second.json()["detail"]

    plan_url = f"/api/warehouses/{warehouse_id}/reorganization/plans/{plan['id']}"
    cancelled = client.post(f"{plan_url}/cancel", headers=owner)
    assert cancelled.status_code == 200
    assert cancelled.json()["destination_box"]["id"] == destination["id"]
    assert client.get(
        f"/api/warehouses/{warehouse_id}/boxes/{destination['id']}", headers=owner
    ).status_code == 200
    assert client.get(
        f"/api/warehouses/{warehouse_id}/items/{direct_item['id']}", headers=owner
    ).json()["box_id"] == source["id"]

    invalid_nested_selection = client.post(
        url,
        json={**second_request, "request_id": "nested-request-123", "item_ids": [nested_item["id"]]},
        headers=owner,
    )
    assert invalid_nested_selection.status_code == 400

    medication_box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": "Medicamentos", "kind": "medication"},
        headers=owner,
    ).json()
    invalid_medication_source = client.post(
        url,
        json={
            "request_id": "medication-request-123",
            "source_box_id": medication_box["id"],
            "name": "Otra caja",
            "item_ids": [],
        },
        headers=owner,
    )
    assert invalid_medication_source.status_code == 400

    too_many = client.post(
        url,
        json={
            "request_id": "too-many-request-123",
            "source_box_id": source["id"],
            "name": "Demasiados artículos",
            "item_ids": [f"item-{index}" for index in range(201)],
        },
        headers=owner,
    )
    assert too_many.status_code == 422

    tree = client.get(f"/api/warehouses/{warehouse_id}/boxes/tree", headers=owner).json()
    inbound_box = next(node["box"] for node in tree if node["box"]["is_inbound"])
    inbound_item = create_item(client, warehouse_id, owner, inbound_box["id"], "Artículo recibido")
    inbound_division = client.post(
        url,
        json={
            "request_id": "inbound-request-123",
            "source_box_id": inbound_box["id"],
            "name": "Caja normal de entrada",
            "item_ids": [inbound_item["id"]],
        },
        headers=owner,
    )
    assert inbound_division.status_code == 201, inbound_division.text
    inbound_destination = inbound_division.json()["destination_box"]
    assert inbound_destination["is_inbound"] is False
    assert inbound_destination["kind"] == "normal"
    assert client.get(
        f"/api/warehouses/{warehouse_id}/items/{inbound_item['id']}", headers=owner
    ).json()["box_id"] == inbound_box["id"]


def test_division_rolls_back_box_and_plan_when_sync_logging_fails(client, monkeypatch):
    owner = signup_and_login(client, "reorg-rollback@example.com")
    warehouse = create_warehouse(client, owner, "Rollback warehouse")
    warehouse_id = warehouse["id"]
    source = create_box(client, warehouse_id, owner, "Origen")
    with Session(bind=engine) as db:
        boxes_before = db.scalar(
            select(func.count(Box.id)).where(Box.warehouse_id == warehouse_id)
        )
        plans_before = db.scalar(
            select(func.count(ReorganizationPlan.id)).where(
                ReorganizationPlan.warehouse_id == warehouse_id
            )
        )

    def fail_sync_log(*_args, **_kwargs):
        raise RuntimeError("injected change log failure")

    monkeypatch.setattr(reorganization_endpoint, "append_change_log", fail_sync_log)
    with pytest.raises(RuntimeError, match="injected change log failure"):
        client.post(
            f"/api/warehouses/{warehouse_id}/reorganization/divisions",
            json={
                "request_id": "rollback-request-123",
                "source_box_id": source["id"],
                "name": "Nunca creada",
                "item_ids": [],
            },
            headers=owner,
        )

    with Session(bind=engine) as db:
        assert db.scalar(
            select(func.count(Box.id)).where(Box.warehouse_id == warehouse_id)
        ) == boxes_before
        assert db.scalar(
            select(func.count(ReorganizationPlan.id)).where(
                ReorganizationPlan.warehouse_id == warehouse_id
            )
        ) == plans_before


def test_step_retarget_validates_destinations_regroups_and_exclusion_keeps_item(client):
    owner = signup_and_login(client, "reorg-retarget@example.com")
    warehouse = create_warehouse(client, owner, "Retarget warehouse")
    warehouse_id = warehouse["id"]
    source = create_box(client, warehouse_id, owner, "Origen")
    current_item = create_item(client, warehouse_id, owner, source["id"], "Sierra")
    division = client.post(
        f"/api/warehouses/{warehouse_id}/reorganization/divisions",
        headers=owner,
        json={
            "request_id": "retarget-request-123",
            "source_box_id": source["id"],
            "name": "Destino inicial",
            "item_ids": [current_item["id"]],
        },
    )
    assert division.status_code == 201, division.text
    plan = division.json()
    step_id = plan["steps"][0]["id"]
    plan_id = plan["id"]
    step_url = f"/api/warehouses/{warehouse_id}/reorganization/plans/{plan_id}/steps/{step_id}"

    inbound_tree = client.get(
        f"/api/warehouses/{warehouse_id}/boxes/tree", headers=owner
    ).json()
    inbound_box_id = next(node["box"]["id"] for node in inbound_tree if node["box"]["is_inbound"])
    medication_box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": "Botiquín", "kind": "medication"},
        headers=owner,
    ).json()
    deleted_box = create_box(client, warehouse_id, owner, "Eliminada")
    assert client.request(
        "DELETE",
        f"/api/warehouses/{warehouse_id}/boxes/{deleted_box['id']}",
        json={"force": False},
        headers=owner,
    ).status_code == 200
    other_warehouse = create_warehouse(client, owner, "Another warehouse")
    other_box = create_box(client, other_warehouse["id"], owner, "Caja externa")

    invalid_destinations = [
        (source["id"], 400),
        (inbound_box_id, 400),
        (deleted_box["id"], 400),
        (medication_box["id"], 400),
        (other_box["id"], 404),
    ]
    for destination_id, expected_status in invalid_destinations:
        rejected = client.patch(
            step_url,
            json={"action": "retarget", "destination_box_id": destination_id},
            headers=owner,
        )
        assert rejected.status_code == expected_status, rejected.text

    alternate = create_box(client, warehouse_id, owner, "Destino alternativo")
    retargeted = client.patch(
        step_url,
        json={"action": "retarget", "destination_box_id": alternate["id"]},
        headers=owner,
    )
    assert retargeted.status_code == 200, retargeted.text
    assert retargeted.json()["groups"][0]["destination_box"]["id"] == alternate["id"]
    assert retargeted.json()["steps"][0]["source_box_id"] == source["id"]

    excluded = client.patch(step_url, json={"action": "exclude"}, headers=owner)
    assert excluded.status_code == 200
    assert excluded.json()["steps"][0]["status"] == "excluded"
    assert excluded.json()["groups"] == []
    assert client.get(
        f"/api/warehouses/{warehouse_id}/items/{current_item['id']}", headers=owner
    ).json()["box_id"] == source["id"]


def test_group_confirmation_moves_only_selected_items_and_replays_idempotently(client):
    owner = signup_and_login(client, "reorg-confirm@example.com")
    warehouse = create_warehouse(client, owner, "Confirmation warehouse")
    warehouse_id = warehouse["id"]
    source = create_box(client, warehouse_id, owner, "Origen")
    manual_destination = create_box(client, warehouse_id, owner, "Destino manual")
    items = [
        create_item(client, warehouse_id, owner, source["id"], name)
        for name in ("Taladro", "Sierra", "Martillo", "Linterna")
    ]
    division = client.post(
        f"/api/warehouses/{warehouse_id}/reorganization/divisions",
        headers=owner,
        json={
            "request_id": "confirm-request-123",
            "source_box_id": source["id"],
            "name": "Destino guiado",
            "item_ids": [item["id"] for item in items],
        },
    )
    assert division.status_code == 201, division.text
    plan = division.json()
    destination_id = plan["destination_box"]["id"]
    steps_by_item = {step["item_id"]: step for step in plan["steps"]}

    manually_moved = client.patch(
        f"/api/warehouses/{warehouse_id}/items/{items[1]['id']}",
        headers=owner,
        json={"box_id": manual_destination["id"]},
    )
    assert manually_moved.status_code == 200
    edited_in_place = client.patch(
        f"/api/warehouses/{warehouse_id}/items/{items[2]['id']}",
        headers=owner,
        json={"name": "Martillo actualizado"},
    )
    assert edited_in_place.status_code == 200
    confirmation_url = (
        f"/api/warehouses/{warehouse_id}/reorganization/plans/{plan['id']}/confirmations"
    )
    request = {
        "confirmation_id": "confirmation-request-123",
        "selected_step_ids": [
            steps_by_item[items[0]["id"]]["id"],
            steps_by_item[items[1]["id"]]["id"],
            steps_by_item[items[2]["id"]]["id"],
        ],
    }
    confirmed = client.post(confirmation_url, json=request, headers=owner)
    assert confirmed.status_code == 200, confirmed.text
    result = confirmed.json()
    assert result["applied_step_ids"] == [steps_by_item[items[0]["id"]]["id"]]
    assert set(result["conflict_step_ids"]) == {
        steps_by_item[items[1]["id"]]["id"],
        steps_by_item[items[2]["id"]]["id"],
    }
    assert result["pending_step_ids"] == [steps_by_item[items[3]["id"]]["id"]]

    confirmed_plan = result["plan"]
    current_steps = {step["item_id"]: step for step in confirmed_plan["steps"]}
    assert current_steps[items[0]["id"]]["status"] == "done"
    assert current_steps[items[1]["id"]]["status"] == "conflict"
    assert current_steps[items[2]["id"]]["status"] == "conflict"
    assert current_steps[items[3]["id"]]["status"] == "pending"
    assert current_steps[items[1]["id"]]["current_box"]["id"] == manual_destination["id"]
    assert current_steps[items[2]["id"]]["current_box"]["id"] == source["id"]
    assert "cambió" in current_steps[items[2]["id"]]["conflict_reason"]
    assert client.get(
        f"/api/warehouses/{warehouse_id}/items/{items[0]['id']}", headers=owner
    ).json()["box_id"] == destination_id
    assert client.get(
        f"/api/warehouses/{warehouse_id}/items/{items[1]['id']}", headers=owner
    ).json()["box_id"] == manual_destination["id"]
    remaining = client.get(
        f"/api/warehouses/{warehouse_id}/items/{items[3]['id']}", headers=owner
    ).json()
    assert remaining["box_id"] == source["id"]
    assert remaining["stock"] == items[3]["stock"]
    assert client.get(
        f"/api/warehouses/{warehouse_id}/items/{items[0]['id']}", headers=owner
    ).json()["stock"] == items[0]["stock"]

    with Session(bind=engine) as db:
        move_events = db.scalars(
            select(ActivityEvent.event_type).where(
                ActivityEvent.entity_id == items[0]["id"],
                ActivityEvent.event_type == "item.moved",
            )
        ).all()
        sync_actions = db.scalars(
            select(ChangeLog.action).where(
                ChangeLog.warehouse_id == warehouse_id,
                ChangeLog.entity_type == "item",
                ChangeLog.entity_id == items[0]["id"],
                ChangeLog.action == "update",
            )
        ).all()
        assert len(move_events) == 1
        assert len(sync_actions) == 1

    replay = client.post(confirmation_url, json=request, headers=owner)
    assert replay.status_code == 200
    assert replay.json()["idempotent_replay"] is True
    assert replay.json()["applied_step_ids"] == result["applied_step_ids"]
    status_check = client.get(
        f"{confirmation_url}/{request['confirmation_id']}", headers=owner
    )
    assert status_check.status_code == 200
    assert status_check.json()["result"]["applied_step_ids"] == result["applied_step_ids"]
    assert client.get(
        f"{confirmation_url}/confirmation-missing-123", headers=owner
    ).status_code == 404
    different_request = {
        **request,
        "selected_step_ids": [steps_by_item[items[3]["id"]]["id"]],
    }
    assert client.post(confirmation_url, json=different_request, headers=owner).status_code == 409


def test_group_confirmation_rolls_back_item_step_activity_and_sync_together(client, monkeypatch):
    owner = signup_and_login(client, "reorg-confirm-rollback@example.com")
    warehouse = create_warehouse(client, owner, "Confirmation rollback")
    warehouse_id = warehouse["id"]
    source = create_box(client, warehouse_id, owner, "Origen")
    item = create_item(client, warehouse_id, owner, source["id"], "Taladro")
    division = client.post(
        f"/api/warehouses/{warehouse_id}/reorganization/divisions",
        headers=owner,
        json={
            "request_id": "confirm-rollback-123",
            "source_box_id": source["id"],
            "name": "Destino",
            "item_ids": [item["id"]],
        },
    ).json()
    step = division["steps"][0]

    def fail_sync_log(*_args, **_kwargs):
        raise RuntimeError("injected guided move sync failure")

    monkeypatch.setattr(item_movement_service, "append_change_log", fail_sync_log)
    with pytest.raises(RuntimeError, match="injected guided move sync failure"):
        client.post(
            f"/api/warehouses/{warehouse_id}/reorganization/plans/{division['id']}/confirmations",
            headers=owner,
            json={
                "confirmation_id": "confirm-rollback-id-123",
                "selected_step_ids": [step["id"]],
            },
        )

    with Session(bind=engine) as db:
        stored_step = db.get(ReorganizationStep, step["id"])
        assert stored_step is not None and stored_step.status == "pending"
        assert db.scalar(
            select(func.count(ActivityEvent.id)).where(
                ActivityEvent.entity_id == item["id"],
                ActivityEvent.event_type == "item.moved",
            )
        ) == 0
        assert db.scalar(
            select(func.count(ChangeLog.seq)).where(
                ChangeLog.entity_id == item["id"],
                ChangeLog.action == "update",
            )
        ) == 0
    current = client.get(f"/api/warehouses/{warehouse_id}/items/{item['id']}", headers=owner)
    assert current.json()["box_id"] == source["id"]


def test_group_confirmation_marks_steps_as_conflicts_when_destination_was_deleted(client):
    owner = signup_and_login(client, "reorg-confirm-deleted-destination@example.com")
    warehouse = create_warehouse(client, owner, "Deleted destination")
    warehouse_id = warehouse["id"]
    source = create_box(client, warehouse_id, owner, "Origen")
    item = create_item(client, warehouse_id, owner, source["id"], "Sierra")
    division = client.post(
        f"/api/warehouses/{warehouse_id}/reorganization/divisions",
        headers=owner,
        json={
            "request_id": "deleted-destination-request-123",
            "source_box_id": source["id"],
            "name": "Destino que se elimina",
            "item_ids": [item["id"]],
        },
    ).json()
    destination_id = division["destination_box"]["id"]
    assert client.request(
        "DELETE",
        f"/api/warehouses/{warehouse_id}/boxes/{destination_id}",
        json={"force": False},
        headers=owner,
    ).status_code == 200

    confirmation = client.post(
        f"/api/warehouses/{warehouse_id}/reorganization/plans/{division['id']}/confirmations",
        headers=owner,
        json={
            "confirmation_id": "deleted-destination-confirm-123",
            "selected_step_ids": [division["steps"][0]["id"]],
        },
    )
    assert confirmation.status_code == 200
    step = confirmation.json()["plan"]["steps"][0]
    assert step["status"] == "conflict"
    assert "eliminó" in step["conflict_reason"]
    assert client.get(
        f"/api/warehouses/{warehouse_id}/items/{item['id']}", headers=owner
    ).json()["box_id"] == source["id"]


def test_undo_restores_unchanged_items_and_reports_partial_conflicts(client):
    owner = signup_and_login(client, "reorg-undo-partial@example.com")
    warehouse = create_warehouse(client, owner, "Partial undo")
    warehouse_id = warehouse["id"]
    source = create_box(client, warehouse_id, owner, "Origen")
    manual_destination = create_box(client, warehouse_id, owner, "Movimiento posterior")
    items = [
        create_item(client, warehouse_id, owner, source["id"], name)
        for name in ("Taladro", "Sierra")
    ]
    division = client.post(
        f"/api/warehouses/{warehouse_id}/reorganization/divisions",
        headers=owner,
        json={
            "request_id": "undo-partial-request-123",
            "source_box_id": source["id"],
            "name": "Destino guiado",
            "item_ids": [item["id"] for item in items],
        },
    ).json()
    steps_by_item = {step["item_id"]: step for step in division["steps"]}
    plan_url = f"/api/warehouses/{warehouse_id}/reorganization/plans/{division['id']}"
    confirmation_url = f"{plan_url}/confirmations"
    confirmation = client.post(
        confirmation_url,
        headers=owner,
        json={
            "confirmation_id": "undo-partial-confirm-123",
            "selected_step_ids": [step["id"] for step in division["steps"]],
        },
    )
    assert confirmation.status_code == 200
    assert client.patch(
        f"/api/warehouses/{warehouse_id}/items/{items[1]['id']}",
        headers=owner,
        json={"box_id": manual_destination["id"]},
    ).status_code == 200

    undo_url = f"{plan_url}/undo"
    undo_request = {"undo_id": "undo-partial-request-123"}
    undone = client.post(undo_url, headers=owner, json=undo_request)
    assert undone.status_code == 200, undone.text
    undo_result = undone.json()
    assert undo_result["restored_step_ids"] == [steps_by_item[items[0]["id"]]["id"]]
    assert undo_result["conflict_step_ids"] == [steps_by_item[items[1]["id"]]["id"]]
    undo_steps = {step["item_id"]: step for step in undo_result["plan"]["steps"]}
    assert undo_steps[items[0]["id"]]["status"] == "pending"
    assert undo_steps[items[1]["id"]]["status"] == "conflict"
    assert client.get(
        f"/api/warehouses/{warehouse_id}/items/{items[0]['id']}", headers=owner
    ).json()["box_id"] == source["id"]
    assert client.get(
        f"/api/warehouses/{warehouse_id}/items/{items[1]['id']}", headers=owner
    ).json()["box_id"] == manual_destination["id"]

    replay = client.post(undo_url, headers=owner, json=undo_request)
    assert replay.status_code == 200
    assert replay.json()["idempotent_replay"] is True
    assert replay.json()["restored_step_ids"] == undo_result["restored_step_ids"]
    assert client.post(undo_url, headers=owner, json={"undo_id": "undo-too-deep-123"}).status_code == 409


def test_undo_targets_only_the_latest_group_and_rejects_cancelled_plans(client):
    owner = signup_and_login(client, "reorg-undo-latest@example.com")
    warehouse = create_warehouse(client, owner, "Latest undo")
    warehouse_id = warehouse["id"]
    source = create_box(client, warehouse_id, owner, "Origen")
    items = [
        create_item(client, warehouse_id, owner, source["id"], name)
        for name in ("Taladro", "Sierra")
    ]
    division = client.post(
        f"/api/warehouses/{warehouse_id}/reorganization/divisions",
        headers=owner,
        json={
            "request_id": "undo-latest-request-123",
            "source_box_id": source["id"],
            "name": "Destino uno",
            "item_ids": [item["id"] for item in items],
        },
    ).json()
    step_by_item = {step["item_id"]: step for step in division["steps"]}
    plan_url = f"/api/warehouses/{warehouse_id}/reorganization/plans/{division['id']}"
    alternate = create_box(client, warehouse_id, owner, "Destino dos")
    retargeted = client.patch(
        f"{plan_url}/steps/{step_by_item[items[1]['id']]['id']}",
        headers=owner,
        json={"action": "retarget", "destination_box_id": alternate["id"]},
    )
    assert retargeted.status_code == 200

    first_group_step = step_by_item[items[0]["id"]]["id"]
    second_group_step = step_by_item[items[1]["id"]]["id"]
    for confirmation_id, step_id in (
        ("undo-group-one-confirm-123", first_group_step),
        ("undo-group-two-confirm-123", second_group_step),
    ):
        confirmed = client.post(
            f"{plan_url}/confirmations",
            headers=owner,
            json={"confirmation_id": confirmation_id, "selected_step_ids": [step_id]},
        )
        assert confirmed.status_code == 200, confirmed.text

    undo = client.post(
        f"{plan_url}/undo",
        headers=owner,
        json={"undo_id": "undo-latest-group-123"},
    )
    assert undo.status_code == 200
    assert undo.json()["restored_step_ids"] == [second_group_step]
    assert client.get(
        f"/api/warehouses/{warehouse_id}/items/{items[0]['id']}", headers=owner
    ).json()["box_id"] == division["destination_box"]["id"]
    assert client.get(
        f"/api/warehouses/{warehouse_id}/items/{items[1]['id']}", headers=owner
    ).json()["box_id"] == source["id"]

    assert client.post(f"{plan_url}/cancel", headers=owner).status_code == 200
    cancelled_undo = client.post(
        f"{plan_url}/undo",
        headers=owner,
        json={"undo_id": "undo-cancelled-plan-123"},
    )
    assert cancelled_undo.status_code == 409

    completed_item = create_item(client, warehouse_id, owner, source["id"], "Nivel")
    completed_plan = client.post(
        f"/api/warehouses/{warehouse_id}/reorganization/divisions",
        headers=owner,
        json={
            "request_id": "undo-completed-request-123",
            "source_box_id": source["id"],
            "name": "Destino completado",
            "item_ids": [completed_item["id"]],
        },
    ).json()
    completed_step = completed_plan["steps"][0]
    assert client.post(
        f"/api/warehouses/{warehouse_id}/reorganization/plans/{completed_plan['id']}/confirmations",
        headers=owner,
        json={
            "confirmation_id": "undo-completed-confirm-123",
            "selected_step_ids": [completed_step["id"]],
        },
    ).status_code == 200
    with Session(bind=engine) as db:
        stored_plan = db.get(ReorganizationPlan, completed_plan["id"])
        assert stored_plan is not None
        stored_plan.status = "completed"
        db.commit()
    completed_undo = client.post(
        f"/api/warehouses/{warehouse_id}/reorganization/plans/{completed_plan['id']}/undo",
        headers=owner,
        json={"undo_id": "undo-completed-plan-123"},
    )
    assert completed_undo.status_code == 409


def test_conflict_resolution_and_close_summary_require_no_pending_steps(client):
    owner = signup_and_login(client, "reorg-close@example.com")
    warehouse = create_warehouse(client, owner, "Close plan")
    warehouse_id = warehouse["id"]
    source = create_box(client, warehouse_id, owner, "Origen")
    manual_destination = create_box(client, warehouse_id, owner, "Ubicación actual")
    alternate_destination = create_box(client, warehouse_id, owner, "Otro destino")
    items = [
        create_item(client, warehouse_id, owner, source["id"], name)
        for name in ("Taladro", "Sierra", "Martillo", "Lámpara", "Nivel")
    ]
    division = client.post(
        f"/api/warehouses/{warehouse_id}/reorganization/divisions",
        headers=owner,
        json={
            "request_id": "close-plan-request-123",
            "source_box_id": source["id"],
            "name": "Destino de división",
            "item_ids": [item["id"] for item in items],
        },
    ).json()
    steps = {step["item_id"]: step for step in division["steps"]}
    plan_url = f"/api/warehouses/{warehouse_id}/reorganization/plans/{division['id']}"
    for item in (items[1], items[3]):
        assert client.patch(
            f"/api/warehouses/{warehouse_id}/items/{item['id']}",
            headers=owner,
            json={"box_id": manual_destination["id"]},
        ).status_code == 200
    assert client.patch(
        f"/api/warehouses/{warehouse_id}/items/{items[2]['id']}",
        headers=owner,
        json={"name": "Martillo actualizado"},
    ).status_code == 200

    confirmation = client.post(
        f"{plan_url}/confirmations",
        headers=owner,
        json={
            "confirmation_id": "close-plan-confirm-123",
            "selected_step_ids": [steps[item["id"]]["id"] for item in items[:4]],
        },
    )
    assert confirmation.status_code == 200
    assert set(confirmation.json()["conflict_step_ids"]) == {
        steps[items[1]["id"]]["id"],
        steps[items[2]["id"]]["id"],
        steps[items[3]["id"]]["id"],
    }
    assert client.post(f"{plan_url}/close", headers=owner).status_code == 409

    skipped = client.patch(
        f"{plan_url}/steps/{steps[items[1]['id']]['id']}",
        headers=owner,
        json={"action": "skip"},
    )
    assert skipped.status_code == 200
    assert next(step for step in skipped.json()["steps"] if step["id"] == steps[items[1]["id"]]["id"])["status"] == "skipped"

    retargeted = client.patch(
        f"{plan_url}/steps/{steps[items[2]['id']]['id']}",
        headers=owner,
        json={"action": "retarget", "destination_box_id": alternate_destination["id"]},
    )
    assert retargeted.status_code == 200
    assert next(step for step in retargeted.json()["steps"] if step["id"] == steps[items[2]["id"]]["id"])["status"] == "pending"
    assert client.post(
        f"{plan_url}/confirmations",
        headers=owner,
        json={
            "confirmation_id": "close-plan-retarget-confirm-123",
            "selected_step_ids": [steps[items[2]["id"]]["id"]],
        },
    ).status_code == 200

    accepted = client.patch(
        f"{plan_url}/steps/{steps[items[3]['id']]['id']}",
        headers=owner,
        json={"action": "accept_location"},
    )
    assert accepted.status_code == 200
    assert next(step for step in accepted.json()["steps"] if step["id"] == steps[items[3]["id"]]["id"])["status"] == "resolved"
    assert client.patch(
        f"{plan_url}/steps/{steps[items[4]['id']]['id']}",
        headers=owner,
        json={"action": "exclude"},
    ).status_code == 200

    closed = client.post(f"{plan_url}/close", headers=owner)
    assert closed.status_code == 200
    assert closed.json()["status"] == "completed"
    assert closed.json()["summary"] == {
        "total_steps": 5,
        "moved_items": 2,
        "omitted_items": 2,
        "excluded_items": 1,
        "pending_items": 0,
        "conflict_items": 0,
    }
    assert closed.json()["progress"]["percent"] == 100
    assert client.get(
        f"/api/warehouses/{warehouse_id}/reorganization/active", headers=owner
    ).json() is None
    repeated_close = client.post(f"{plan_url}/close", headers=owner)
    assert repeated_close.status_code == 200
    assert repeated_close.json()["version"] == closed.json()["version"]
