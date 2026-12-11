import uuid

from test_warehouse_roles import create_warehouse, invite_and_accept, signup_and_login


def command(kind, item_id, payload=None, command_id=None):
    return {
        "command_id": command_id or str(uuid.uuid4()),
        "type": kind,
        "entity_id": item_id,
        "payload": payload or {},
    }


def push(client, headers, warehouse_id, commands):
    return client.post(
        "/api/sync/push",
        headers=headers,
        json={"warehouse_id": warehouse_id, "device_id": "device-1", "commands": commands},
    )


def setup_item(client, headers, warehouse_id):
    box = client.post(f"/api/warehouses/{warehouse_id}/boxes", headers=headers, json={"name": "Box"})
    item = client.post(
        f"/api/warehouses/{warehouse_id}/items",
        headers=headers,
        json={"box_id": box.json()["id"], "name": "Item"},
    )
    assert item.status_code == 201
    return item.json()["id"]


def test_administrator_and_contributor_can_push_stock_and_favorites_once(client):
    admin = signup_and_login(client, "sync-admin@example.com")
    contributor = signup_and_login(client, "sync-contributor@example.com")
    warehouse_id = create_warehouse(client, admin)["id"]
    invite_and_accept(client, warehouse_id, admin, contributor, "sync-contributor@example.com")
    item_id = setup_item(client, admin, warehouse_id)

    admin_command = command("stock.adjust", item_id, {"delta": 1})
    assert push(client, admin, warehouse_id, [admin_command]).status_code == 200
    stock_command = command("stock.adjust", item_id, {"delta": 1})
    favorite_command = command("item.favorite", item_id)
    response = push(client, contributor, warehouse_id, [stock_command, favorite_command])
    assert response.status_code == 200
    assert response.json()["applied_command_ids"] == [stock_command["command_id"], favorite_command["command_id"]]
    retry = push(client, contributor, warehouse_id, [stock_command, favorite_command])
    assert retry.status_code == 200
    assert retry.json()["skipped_command_ids"] == [stock_command["command_id"], favorite_command["command_id"]]
    item = client.get(f"/api/warehouses/{warehouse_id}/items/{item_id}", headers=contributor).json()
    assert item["stock"] == 3
    assert item["is_favorite"] is True
    assert push(client, contributor, warehouse_id, [command("item.unfavorite", item_id)]).status_code == 200
    assert client.get(f"/api/warehouses/{warehouse_id}/items/{item_id}", headers=contributor).json()["is_favorite"] is False


def test_contributor_privileged_or_mixed_batch_has_no_partial_effects(client):
    admin = signup_and_login(client, "sync-mixed-admin@example.com")
    contributor = signup_and_login(client, "sync-mixed-contributor@example.com")
    warehouse_id = create_warehouse(client, admin)["id"]
    invite_and_accept(client, warehouse_id, admin, contributor, "sync-mixed-contributor@example.com")
    item_id = setup_item(client, admin, warehouse_id)
    before = client.get(f"/api/warehouses/{warehouse_id}/items/{item_id}", headers=admin).json()["stock"]
    stock = command("stock.adjust", item_id, {"delta": 1})
    privileged = command("item.delete", item_id)
    assert push(client, contributor, warehouse_id, [privileged]).status_code == 403
    assert push(client, contributor, warehouse_id, [stock, privileged]).status_code == 403
    assert client.get(f"/api/warehouses/{warehouse_id}/items/{item_id}", headers=admin).json()["stock"] == before
    assert push(client, admin, warehouse_id, [stock]).json()["applied_command_ids"] == [stock["command_id"]]


def test_push_requires_current_membership_and_warehouse_isolation(client):
    admin = signup_and_login(client, "sync-isolation-admin@example.com")
    member = signup_and_login(client, "sync-isolation-member@example.com")
    outsider = signup_and_login(client, "sync-isolation-outsider@example.com")
    first = create_warehouse(client, admin)["id"]
    second = create_warehouse(client, outsider)["id"]
    invite_and_accept(client, first, admin, member, "sync-isolation-member@example.com")
    item_id = setup_item(client, admin, first)
    stock = command("stock.adjust", item_id, {"delta": 1})
    assert push(client, outsider, first, [stock]).status_code == 403
    assert push(client, member, second, [stock]).status_code == 403
    assert push(client, member, first, [stock]).status_code == 200
    cross = push(client, member, first, [command("stock.adjust", setup_item(client, outsider, second), {"delta": 1})])
    assert cross.status_code == 404
    members = client.get(f"/api/warehouses/{first}/members", headers=admin).json()
    member_id = next(row["user_id"] for row in members if row["email"] == "sync-isolation-member@example.com")
    assert client.delete(f"/api/warehouses/{first}/members/{member_id}", headers=admin).status_code == 200
    assert push(client, member, first, [command("item.favorite", item_id)]).status_code == 403


def test_foreign_command_ids_do_not_expose_conflicts_or_apply_partial_batch(client):
    owner = signup_and_login(client, "sync-id-owner@example.com")
    contributor = signup_and_login(client, "sync-id-contributor@example.com")
    first = create_warehouse(client, owner)["id"]
    second = create_warehouse(client, owner)["id"]
    invite_and_accept(client, first, owner, contributor, "sync-id-contributor@example.com")
    first_item = setup_item(client, owner, first)
    second_item = setup_item(client, owner, second)

    processed = command("stock.adjust", second_item, {"delta": 1})
    assert push(client, owner, second, [processed]).status_code == 200
    before = client.get(f"/api/warehouses/{first}/items/{first_item}", headers=owner).json()["stock"]
    own = command("stock.adjust", first_item, {"delta": 1})
    foreign = command("stock.adjust", first_item, {"delta": 1}, processed["command_id"])
    response = push(client, contributor, first, [own, foreign])
    assert response.status_code == 409
    assert client.get(f"/api/warehouses/{first}/items/{first_item}", headers=owner).json()["stock"] == before

    initial = client.get(f"/api/warehouses/{second}/items/{second_item}", headers=owner).json()["version"]
    assert client.patch(
        f"/api/warehouses/{second}/items/{second_item}", headers=owner, json={"name": "Changed"}
    ).status_code == 200
    conflict_command = command("item.update", second_item, {"name": "Private name"})
    conflict_command["base_version"] = initial
    conflict_response = push(client, owner, second, [conflict_command])
    assert conflict_response.status_code == 200
    assert len(conflict_response.json()["conflicts"]) == 1
    foreign_conflict = command("item.favorite", first_item, command_id=conflict_command["command_id"])
    response = push(client, contributor, first, [foreign_conflict])
    assert response.status_code == 409
    assert "Private name" not in response.text


def test_offline_favorite_rejects_deleted_item_like_online_endpoint(client):
    owner = signup_and_login(client, "sync-deleted-owner@example.com")
    contributor = signup_and_login(client, "sync-deleted-contributor@example.com")
    warehouse_id = create_warehouse(client, owner)["id"]
    invite_and_accept(client, warehouse_id, owner, contributor, "sync-deleted-contributor@example.com")
    item_id = setup_item(client, owner, warehouse_id)
    assert client.delete(f"/api/warehouses/{warehouse_id}/items/{item_id}", headers=owner).status_code == 200
    online = client.post(
        f"/api/warehouses/{warehouse_id}/items/{item_id}/favorite",
        headers=contributor,
        json={"is_favorite": True},
    )
    offline = push(client, contributor, warehouse_id, [command("item.favorite", item_id)])
    assert online.status_code == offline.status_code == 404


def test_contributor_cannot_pull_or_resolve_conflicts(client):
    owner = signup_and_login(client, "sync-priv-owner@example.com")
    contributor = signup_and_login(client, "sync-priv-contributor@example.com")
    warehouse_id = create_warehouse(client, owner)["id"]
    invite_and_accept(client, warehouse_id, owner, contributor, "sync-priv-contributor@example.com")
    assert client.get(
        "/api/sync/pull", headers=contributor, params={"warehouse_id": warehouse_id}
    ).status_code == 403
    assert client.post(
        "/api/sync/resolve", headers=contributor,
        json={"warehouse_id": warehouse_id, "conflict_id": str(uuid.uuid4()), "resolution": "keep_server"},
    ).status_code == 403
