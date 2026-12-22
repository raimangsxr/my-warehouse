"""Readable, filterable activity: labels, groups, cursor pages and the new item events."""

from uuid import uuid4

import pytest
from sqlalchemy import event
from test_warehouse_roles import create_warehouse, invite_and_accept, signup_and_login

from app.db.session import engine
from app.services import item_movement as item_movement_service


def api(warehouse_id: str, path: str = "") -> str:
    return f"/api/warehouses/{warehouse_id}{path}"


def make_box(client, headers, warehouse_id, name):
    response = client.post(api(warehouse_id, "/boxes"), headers=headers, json={"name": name})
    assert response.status_code == 201
    return response.json()["id"]


def make_item(client, headers, warehouse_id, box_id, name, **extra):
    response = client.post(api(warehouse_id, "/items"), headers=headers, json={"box_id": box_id, "name": name, **extra})
    assert response.status_code == 201
    return response.json()["id"]


def activity(client, headers, warehouse_id, **params):
    response = client.get(api(warehouse_id, "/activity"), headers=headers, params=params)
    assert response.status_code == 200, response.text
    return response.json()


def adjust(client, headers, warehouse_id, item_id, delta=1):
    response = client.post(
        api(warehouse_id, f"/items/{item_id}/stock/adjust"),
        headers=headers,
        json={"delta": delta, "command_id": str(uuid4())},
    )
    assert response.status_code == 200
    return response.json()


@pytest.fixture()
def shared(client):
    ana = signup_and_login(client, "ana-feed@example.com")
    luis = signup_and_login(client, "luis-feed@example.com")
    warehouse_id = create_warehouse(client, ana, name="Casa")["id"]
    invite_and_accept(client, warehouse_id, ana, luis, "luis-feed@example.com")
    garaje = make_box(client, ana, warehouse_id, "Garaje")
    cocina = make_box(client, ana, warehouse_id, "Cocina")
    taladro = make_item(client, ana, warehouse_id, garaje, "Taladro percutor")
    luis_id = client.get("/api/auth/me", headers=luis).json()["id"]
    return {"ana": ana, "luis": luis, "luis_id": luis_id, "wh": warehouse_id, "garaje": garaje, "cocina": cocina, "taladro": taladro}


def test_events_carry_names_and_the_default_response_keeps_its_fields(client, shared):
    adjust(client, shared["ana"], shared["wh"], shared["taladro"])
    events = activity(client, shared["ana"], shared["wh"])
    stock = next(row for row in events if row["event_type"] == "stock.adjusted")
    assert stock["actor_display_name"] == "ana-feed"
    assert stock["entity_label"] == "Taladro percutor"
    assert stock["metadata"]["delta"] == 1
    assert stock["metadata"]["stock_after"] == 2
    assert set(stock) >= {"id", "warehouse_id", "actor_user_id", "event_type", "entity_type", "entity_id", "metadata", "created_at"}
    created = [row for row in events if row["event_type"] == "box.created"]
    assert {row["entity_label"] for row in created} >= {"Garaje", "Cocina"}
    role = next(row for row in events if row["event_type"] == "invite.accepted")
    assert role["actor_display_name"] == "luis-feed"


def test_a_trashed_item_keeps_its_name(client, shared):
    adjust(client, shared["ana"], shared["wh"], shared["taladro"])
    assert client.delete(api(shared["wh"], f"/items/{shared['taladro']}"), headers=shared["ana"]).status_code == 200
    events = activity(client, shared["ana"], shared["wh"], entity_id=shared["taladro"])
    assert {row["event_type"] for row in events} == {"item.created", "stock.adjusted", "item.deleted"}
    assert {row["entity_label"] for row in events} == {"Taladro percutor"}


def test_filters_by_group_person_and_entity(client, shared):
    adjust(client, shared["ana"], shared["wh"], shared["taladro"])
    adjust(client, shared["luis"], shared["wh"], shared["taladro"], delta=-1)
    other = make_item(client, shared["luis"], shared["wh"], shared["cocina"], "Sartén")
    adjust(client, shared["luis"], shared["wh"], other)

    luis_stock = activity(client, shared["ana"], shared["wh"], event_group="stock", actor_user_id=shared["luis_id"])
    assert sorted((row["event_type"], row["entity_id"]) for row in luis_stock) == sorted([("stock.adjusted", other), ("stock.adjusted", shared["taladro"])])
    assert {row["actor_user_id"] for row in luis_stock} == {shared["luis_id"]}

    creations = activity(client, shared["ana"], shared["wh"], event_group="create")
    assert {row["event_type"] for row in creations} <= {"item.created", "box.created"}
    assert {row["entity_label"] for row in creations} >= {"Sartén", "Taladro percutor", "Garaje"}

    admin = activity(client, shared["ana"], shared["wh"], event_group="admin")
    assert {row["event_type"] for row in admin} >= {"warehouse.created", "invite.created", "invite.accepted"}

    assert client.get(api(shared["wh"], "/activity"), headers=shared["ana"], params={"event_group": "nope"}).status_code == 422


def test_pages_follow_the_cursor_without_duplicates_or_gaps(client, shared):
    for _ in range(7):
        adjust(client, shared["ana"], shared["wh"], shared["taladro"])
    everything = activity(client, shared["ana"], shared["wh"], limit=200)
    pages, before = [], None
    while True:
        params = {"limit": 3, **({"before": before} if before else {})}
        page = activity(client, shared["ana"], shared["wh"], **params)
        if not page:
            break
        pages.extend(page)
        before = page[-1]["id"]
    assert [row["id"] for row in pages] == [row["id"] for row in everything]
    assert len({row["id"] for row in pages}) == len(pages)

    stock_pages = activity(client, shared["ana"], shared["wh"], event_group="stock", limit=4)
    rest = activity(client, shared["ana"], shared["wh"], event_group="stock", limit=50, before=stock_pages[-1]["id"])
    assert len(stock_pages) + len(rest) == 7
    assert {row["event_type"] for row in rest} == {"stock.adjusted"}


def test_cursor_and_access_are_scoped_to_the_warehouse(client, shared):
    stranger = signup_and_login(client, "stranger-feed@example.com")
    other_wh = create_warehouse(client, stranger, name="Ajeno")["id"]
    foreign_event = activity(client, stranger, other_wh)[0]["id"]

    assert client.get(api(shared["wh"], "/activity"), headers=stranger).status_code == 403
    assert client.get(api(shared["wh"], "/activity"), headers=shared["ana"], params={"before": foreign_event}).status_code == 400
    assert client.get(api(shared["wh"], "/activity"), headers=shared["ana"], params={"before": str(uuid4())}).status_code == 400


def test_labels_are_resolved_with_a_bounded_number_of_queries(client, shared):
    for index in range(12):
        item_id = make_item(client, shared["ana"], shared["wh"], shared["garaje"], f"Artículo {index}")
        adjust(client, shared["luis"], shared["wh"], item_id)
    statements: list[str] = []

    def count(conn, cursor, statement, *args):
        statements.append(statement)

    event.listen(engine, "before_cursor_execute", count)
    try:
        events = activity(client, shared["ana"], shared["wh"], limit=200)
    finally:
        event.remove(engine, "before_cursor_execute", count)
    assert len(events) > 30
    selects = [statement for statement in statements if statement.lstrip().upper().startswith("SELECT")]
    # Auth and membership checks, the page, then at most one lookup per kind of name.
    assert len(selects) <= 10, selects


def test_moving_and_editing_an_item_records_what_changed(client, shared):
    wh, ana = shared["wh"], shared["ana"]
    moved = client.patch(api(wh, f"/items/{shared['taladro']}"), headers=ana, json={"box_id": shared["cocina"]})
    assert moved.status_code == 200
    edited = client.patch(
        api(wh, f"/items/{shared['taladro']}"),
        headers=ana,
        json={"name": "Taladro percutor", "description": "Con maletín privado", "highlight_note": "Cajón azul", "tags": ["bricolaje"]},
    )
    assert edited.status_code == 200
    same = client.patch(api(wh, f"/items/{shared['taladro']}"), headers=ana, json={"description": "Con maletín privado"})
    assert same.status_code == 200

    events = activity(client, ana, wh, entity_id=shared["taladro"])
    kinds = [row["event_type"] for row in events]
    assert kinds.count("item.moved") == 1
    assert kinds.count("item.updated") == 1
    move = next(row for row in events if row["event_type"] == "item.moved")
    assert move["metadata"] == {
        "name": "Taladro percutor",
        "from_box_id": shared["garaje"],
        "from_box_name": "Garaje",
        "to_box_id": shared["cocina"],
        "to_box_name": "Cocina",
    }
    update = next(row for row in events if row["event_type"] == "item.updated")
    assert update["metadata"] == {"name": "Taladro percutor", "fields": ["description", "highlight_note", "tags"]}
    assert "Con maletín privado" not in str(update["metadata"])
    assert [row["event_type"] for row in activity(client, ana, wh, event_group="move")] == ["item.moved"]


def test_batch_move_names_the_destination(client, shared):
    second = make_item(client, shared["ana"], shared["wh"], shared["garaje"], "Alargador")
    response = client.post(
        api(shared["wh"], "/items/batch"),
        headers=shared["ana"],
        json={"item_ids": [shared["taladro"], second], "action": "move", "target_box_id": shared["cocina"]},
    )
    assert response.status_code == 200
    batch = activity(client, shared["ana"], shared["wh"], event_group="move")[0]
    assert batch["event_type"] == "items.batch.move"
    assert batch["metadata"] == {"count": 2, "target_box_id": shared["cocina"], "target_box_name": "Cocina"}


def test_a_failed_activity_write_rolls_back_the_item_change(client, shared, monkeypatch):
    original = item_movement_service.record_activity

    def fail(db, **kwargs):
        original(db, **kwargs)
        db.flush()
        raise RuntimeError("injected activity failure")

    monkeypatch.setattr(item_movement_service, "record_activity", fail)
    with pytest.raises(RuntimeError, match="injected activity failure"):
        client.patch(api(shared["wh"], f"/items/{shared['taladro']}"), headers=shared["ana"], json={"box_id": shared["cocina"]})
    monkeypatch.setattr(item_movement_service, "record_activity", original)

    item = client.get(api(shared["wh"], f"/items/{shared['taladro']}"), headers=shared["ana"]).json()
    assert item["box_id"] == shared["garaje"]
    assert [row["event_type"] for row in activity(client, shared["ana"], shared["wh"], entity_id=shared["taladro"])] == ["item.created"]


def test_member_emails_in_labels_are_reserved_to_administrators(client, shared):
    # Luis clears his display name: the only label left for him would be his email.
    assert client.patch("/api/auth/me", headers=shared["luis"], json={"display_name": ""}).status_code == 200
    adjust(client, shared["luis"], shared["wh"], shared["taladro"])
    invite = client.post(
        api(shared["wh"], "/invites"), headers=shared["ana"], json={"email": "pepa-feed@example.com", "role": "contributor"}
    )
    assert invite.status_code in (200, 201), invite.text

    contributor = activity(client, shared["luis"], shared["wh"])
    luis_rows = [row for row in contributor if row["actor_user_id"] == shared["luis_id"]]
    assert luis_rows and all(row["actor_display_name"] is None for row in luis_rows)
    invites = [row for row in contributor if row["event_type"] == "invite.accepted"]
    assert invites and all(row["entity_label"] is None for row in invites)
    assert not any("@" in (row["actor_display_name"] or "") + (row["entity_label"] or "") for row in contributor)

    admin = activity(client, shared["ana"], shared["wh"])
    assert {row["actor_display_name"] for row in admin if row["actor_user_id"] == shared["luis_id"]} == {"luis-feed@example.com"}
    accepted = next(row for row in admin if row["event_type"] == "invite.accepted")
    assert accepted["entity_label"] == "luis-feed@example.com"
