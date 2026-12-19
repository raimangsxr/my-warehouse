"""End-to-end HTTP exercise of the reorganization API on PostgreSQL."""

import os
import uuid

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.db import base as _db_base  # noqa: F401
from app.db.session import get_db
from app.main import app
from app.models.activity_event import ActivityEvent
from app.models.base import Base
from app.models.box import Box
from app.models.item import Item
from app.models.membership import WAREHOUSE_ROLE_ADMINISTRATOR, Membership
from app.models.reorganization import ReorganizationPlan, ReorganizationStep
from app.models.user import User
from app.models.warehouse import Warehouse
from app.services.security import build_access_token


@pytest.fixture()
def postgres_api():
    admin_url = os.getenv("TEST_POSTGRES_URL")
    if not admin_url:
        if os.getenv("CI") == "true":
            pytest.fail("TEST_POSTGRES_URL is required in CI for the PostgreSQL API exercise")
        pytest.skip("TEST_POSTGRES_URL is required for the PostgreSQL API exercise")

    database_name = f"reorganization_api_{uuid.uuid4().hex}"
    admin_engine = create_engine(admin_url, isolation_level="AUTOCOMMIT")
    with admin_engine.connect() as connection:
        connection.execute(text(f'CREATE DATABASE "{database_name}"'))
    database_url = make_url(admin_url).set(database=database_name).render_as_string(hide_password=False)
    engine = create_engine(database_url, pool_size=4, max_overflow=4)
    Base.metadata.create_all(bind=engine)

    user_id, warehouse_id = str(uuid.uuid4()), str(uuid.uuid4())
    parent_id, source_id, manual_destination_id = (str(uuid.uuid4()) for _ in range(3))
    item_ids = [str(uuid.uuid4()), str(uuid.uuid4())]
    with Session(bind=engine) as db:
        user = User(id=user_id, email=f"{user_id}@example.test", password_hash="test-hash")
        db.add(user)
        db.flush()
        warehouse = Warehouse(id=warehouse_id, name="API integration warehouse", created_by=user_id)
        db.add(warehouse)
        db.flush()
        user.default_warehouse_id = warehouse_id
        db.add(Membership(user_id=user_id, warehouse_id=warehouse_id, role=WAREHOUSE_ROLE_ADMINISTRATOR))
        parent = Box(
            id=parent_id, warehouse_id=warehouse_id, parent_box_id=None, name="Estantería",
            short_code="EST1", qr_token=f"qr-{uuid.uuid4()}", kind="normal", is_inbound=False,
        )
        source = Box(
            id=source_id, warehouse_id=warehouse_id, parent_box_id=parent_id, name="Herramientas",
            short_code="HER1", qr_token=f"qr-{uuid.uuid4()}", kind="normal", is_inbound=False,
        )
        manual_destination = Box(
            id=manual_destination_id, warehouse_id=warehouse_id, parent_box_id=None, name="Caja manual",
            short_code="MAN1", qr_token=f"qr-{uuid.uuid4()}", kind="normal", is_inbound=False,
        )
        db.add_all((parent, source, manual_destination))
        db.flush()
        db.add_all(
            Item(id=item_id, warehouse_id=warehouse_id, box_id=source_id, name=name)
            for item_id, name in zip(item_ids, ("Taladro", "Sierra"), strict=True)
        )
        db.commit()

    def override_db():
        session = Session(bind=engine)
        try:
            yield session
        finally:
            session.close()

    app.dependency_overrides[get_db] = override_db
    headers = {"Authorization": f"Bearer {build_access_token(user_id)}"}
    try:
        with TestClient(app) as client:
            yield client, engine, headers, {
                "user_id": user_id,
                "warehouse_id": warehouse_id,
                "parent_id": parent_id,
                "source_id": source_id,
                "manual_destination_id": manual_destination_id,
                "item_ids": item_ids,
            }
    finally:
        app.dependency_overrides.clear()
        engine.dispose()
        with admin_engine.connect() as connection:
            connection.execute(text(f'DROP DATABASE "{database_name}" WITH (FORCE)'))
        admin_engine.dispose()


def test_real_api_divide_confirm_retry_undo_and_report_concurrent_conflict(postgres_api):
    client, engine, headers, ids = postgres_api
    warehouse_id = ids["warehouse_id"]
    base_url = f"/api/warehouses/{warehouse_id}/reorganization"

    division = client.post(
        f"{base_url}/divisions",
        headers=headers,
        json={
            "request_id": "api-integration-request-123",
            "source_box_id": ids["source_id"],
            "name": "Destino guiado",
            "physical_location": "Estante 5",
            "item_ids": ids["item_ids"],
        },
    )
    assert division.status_code == 201, division.text
    plan = division.json()
    plan_id = plan["id"]
    destination_id = plan["destination_box"]["id"]
    steps_by_item = {step["item_id"]: step for step in plan["steps"]}
    assert plan["source_box"]["path_ids"] == [ids["parent_id"], ids["source_id"]]
    assert plan["destination_box"]["path_ids"] == [ids["parent_id"], destination_id]
    assert all(step["status"] == "pending" for step in plan["steps"])

    # A normal item edit between planning and confirmation must become a conflict.
    manual_move = client.patch(
        f"/api/warehouses/{warehouse_id}/items/{ids['item_ids'][1]}",
        headers=headers,
        json={"box_id": ids["manual_destination_id"]},
    )
    assert manual_move.status_code == 200, manual_move.text

    confirmation_url = f"{base_url}/plans/{plan_id}/confirmations"
    confirmation_payload = {
        "confirmation_id": "api-network-retry-confirm-1",
        "selected_step_ids": [steps_by_item[item_id]["id"] for item_id in ids["item_ids"]],
    }
    first_confirmation = client.post(confirmation_url, headers=headers, json=confirmation_payload)
    assert first_confirmation.status_code == 200, first_confirmation.text
    first_result = first_confirmation.json()
    # Treat the committed response as lost: the client retries with the original id and body.
    retry = client.post(confirmation_url, headers=headers, json=confirmation_payload)
    assert retry.status_code == 200, retry.text
    retry_result = retry.json()
    assert retry_result["idempotent_replay"] is True
    assert retry_result["applied_step_ids"] == first_result["applied_step_ids"] == [steps_by_item[ids["item_ids"][0]]["id"]]
    assert retry_result["conflict_step_ids"] == first_result["conflict_step_ids"] == [steps_by_item[ids["item_ids"][1]]["id"]]

    status = client.get(
        f"{base_url}/plans/{plan_id}/confirmations/{confirmation_payload['confirmation_id']}",
        headers=headers,
    )
    assert status.status_code == 200
    assert status.json()["result"]["applied_step_ids"] == first_result["applied_step_ids"]

    undo = client.post(
        f"{base_url}/plans/{plan_id}/undo",
        headers=headers,
        json={"undo_id": "api-integration-undo-123"},
    )
    assert undo.status_code == 200, undo.text
    assert undo.json()["restored_step_ids"] == [steps_by_item[ids["item_ids"][0]]["id"]]
    assert undo.json()["conflict_step_ids"] == []

    with Session(bind=engine) as db:
        first_item = db.get(Item, ids["item_ids"][0])
        second_item = db.get(Item, ids["item_ids"][1])
        plan_row = db.get(ReorganizationPlan, plan_id)
        step_rows = db.scalars(select(ReorganizationStep).where(ReorganizationStep.plan_id == plan_id)).all()
        moved_events = db.scalars(
            select(ActivityEvent).where(
                ActivityEvent.warehouse_id == warehouse_id,
                ActivityEvent.event_type == "item.moved",
            )
        ).all()
        assert first_item is not None and first_item.box_id == ids["source_id"]
        assert second_item is not None and second_item.box_id == ids["manual_destination_id"]
        assert plan_row is not None and plan_row.status == "active"
        assert {row.status for row in step_rows} == {"pending", "conflict"}
        assert len(moved_events) == 3  # manual move, guided move, and its undo
