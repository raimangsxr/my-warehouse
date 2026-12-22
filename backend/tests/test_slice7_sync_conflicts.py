import uuid


def signup_and_login(client, email: str) -> dict[str, str]:
    client.post(
        "/api/auth/signup",
        json={"email": email, "password": "password123", "display_name": email.split("@")[0]},
    )
    login = client.post("/api/auth/login", json={"email": email, "password": "password123"})
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def create_warehouse(client, headers) -> str:
    res = client.post("/api/warehouses", json={"name": "Sync WH"}, headers=headers)
    assert res.status_code == 201
    return res.json()["id"]


def create_box(client, headers, warehouse_id: str) -> str:
    res = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": "Tools"},
        headers=headers,
    )
    assert res.status_code == 201
    return res.json()["id"]


def test_sync_push_pull_and_conflict_resolution(client, assert_item_search_document_current):
    headers = signup_and_login(client, "slice7-sync@example.com")
    warehouse_id = create_warehouse(client, headers)
    box_id = create_box(client, headers, warehouse_id)

    offline_item_id = str(uuid.uuid4())
    push = client.post(
        "/api/sync/push",
        json={
            "warehouse_id": warehouse_id,
            "device_id": "device-a",
            "commands": [
                {
                    "command_id": str(uuid.uuid4()),
                    "type": "item.create",
                    "entity_id": offline_item_id,
                    "payload": {
                        "box_id": box_id,
                        "name": "Battery Pack",
                        "description": "Pack recargable",
                        "highlight_note": "Cajón azul",
                        "physical_location": "Shelf B",
                        "tags": ["battery"],
                        "aliases": ["power cell"],
                    },
                },
                {
                    "command_id": str(uuid.uuid4()),
                    "type": "stock.adjust",
                    "entity_id": offline_item_id,
                    "payload": {"delta": 1},
                },
            ],
        },
        headers=headers,
    )
    assert push.status_code == 200
    push_body = push.json()
    assert len(push_body["applied_command_ids"]) == 2
    assert push_body["conflicts"] == []
    assert push_body["last_seq"] >= 1
    assert_item_search_document_current(offline_item_id)
    assert "physical_location" not in client.get(
        f"/api/warehouses/{warehouse_id}/items/{offline_item_id}", headers=headers
    ).json()

    pull = client.get(
        "/api/sync/pull",
        params={"warehouse_id": warehouse_id, "since_seq": 0},
        headers=headers,
    )
    assert pull.status_code == 200
    pull_body = pull.json()
    assert pull_body["last_seq"] >= 1
    assert any(change["entity_type"] == "item" and change["action"] == "create" for change in pull_body["changes"])
    assert client.get(
        f"/api/warehouses/{warehouse_id}/items/{offline_item_id}", headers=headers
    ).json()["highlight_note"] == "Cajón azul"

    item_before = client.get(f"/api/warehouses/{warehouse_id}/items/{offline_item_id}", headers=headers)
    assert item_before.status_code == 200
    base_version = item_before.json()["version"]

    server_update = client.patch(
        f"/api/warehouses/{warehouse_id}/items/{offline_item_id}",
        json={"name": "Battery Pack Server"},
        headers=headers,
    )
    assert server_update.status_code == 200

    conflict_push = client.post(
        "/api/sync/push",
        json={
            "warehouse_id": warehouse_id,
            "device_id": "device-a",
            "commands": [
                {
                    "command_id": str(uuid.uuid4()),
                    "type": "item.update",
                    "entity_id": offline_item_id,
                    "base_version": base_version,
                    "payload": {
                        "name": "Battery Pack Client",
                        "highlight_note": "Estante cliente",
                        "physical_location": "Old client shelf",
                    },
                }
            ],
        },
        headers=headers,
    )
    assert conflict_push.status_code == 200
    conflict_body = conflict_push.json()
    assert conflict_body["applied_command_ids"] == []
    assert len(conflict_body["conflicts"]) == 1
    assert conflict_body["conflicts"][0]["client_payload"]["physical_location"] == "Old client shelf"

    conflict_id = conflict_body["conflicts"][0]["id"]
    resolve = client.post(
        "/api/sync/resolve",
        json={
            "warehouse_id": warehouse_id,
            "conflict_id": conflict_id,
            "resolution": "keep_client",
        },
        headers=headers,
    )
    assert resolve.status_code == 200
    assert resolve.json()["conflict"]["status"] == "resolved"

    item_after = client.get(f"/api/warehouses/{warehouse_id}/items/{offline_item_id}", headers=headers)
    assert item_after.status_code == 200
    assert item_after.json()["name"] == "Battery Pack Client"
    assert item_after.json()["highlight_note"] == "Estante cliente"
    assert "physical_location" not in item_after.json()
    assert_item_search_document_current(offline_item_id)

    resolved_changes = client.get(
        "/api/sync/pull",
        params={"warehouse_id": warehouse_id, "since_seq": conflict_body["last_seq"]},
        headers=headers,
    )
    assert resolved_changes.status_code == 200
    assert all(
        "physical_location" not in change["payload"]
        for change in resolved_changes.json()["changes"]
        if change["entity_type"] == "item"
    )


def test_sync_resolve_rejects_merge_without_side_effects(client):
    headers = signup_and_login(client, "slice7-merge-rejected@example.com")
    warehouse_id = create_warehouse(client, headers)
    box_id = create_box(client, headers, warehouse_id)

    created_item = client.post(
        f"/api/warehouses/{warehouse_id}/items",
        json={"box_id": box_id, "name": "Battery Pack"},
        headers=headers,
    )
    assert created_item.status_code == 201
    item_id = created_item.json()["id"]
    base_version = created_item.json()["version"]

    server_update = client.patch(
        f"/api/warehouses/{warehouse_id}/items/{item_id}",
        json={"name": "Battery Pack Server"},
        headers=headers,
    )
    assert server_update.status_code == 200
    server_version = server_update.json()["version"]

    conflict_push = client.post(
        "/api/sync/push",
        json={
            "warehouse_id": warehouse_id,
            "device_id": "device-merge",
            "commands": [
                {
                    "command_id": str(uuid.uuid4()),
                    "type": "item.update",
                    "entity_id": item_id,
                    "base_version": base_version,
                    "payload": {"name": "Battery Pack Client"},
                }
            ],
        },
        headers=headers,
    )
    assert conflict_push.status_code == 200
    conflict_id = conflict_push.json()["conflicts"][0]["id"]

    before_pull = client.get(
        "/api/sync/pull",
        params={"warehouse_id": warehouse_id, "since_seq": 0},
        headers=headers,
    )
    assert before_pull.status_code == 200
    seq_before = before_pull.json()["last_seq"]
    assert any(conflict["id"] == conflict_id for conflict in before_pull.json()["conflicts"])

    rejected = client.post(
        "/api/sync/resolve",
        json={
            "warehouse_id": warehouse_id,
            "conflict_id": conflict_id,
            "resolution": "merge",
            "payload": {},
        },
        headers=headers,
    )
    assert rejected.status_code == 422

    item_after = client.get(f"/api/warehouses/{warehouse_id}/items/{item_id}", headers=headers)
    assert item_after.status_code == 200
    assert item_after.json()["name"] == "Battery Pack Server"
    assert item_after.json()["version"] == server_version

    after_pull = client.get(
        "/api/sync/pull",
        params={"warehouse_id": warehouse_id, "since_seq": seq_before},
        headers=headers,
    )
    assert after_pull.status_code == 200
    assert after_pull.json()["changes"] == []
    assert after_pull.json()["last_seq"] == seq_before
    open_conflict = next(conflict for conflict in after_pull.json()["conflicts"] if conflict["id"] == conflict_id)
    assert open_conflict["status"] == "open"


def test_sync_conflict_resolution_openapi_lists_only_supported_values(client):
    response = client.get("/openapi.json")

    assert response.status_code == 200
    resolution_schema = response.json()["components"]["schemas"]["SyncConflictResolution"]
    assert resolution_schema["enum"] == ["keep_server", "keep_client"]


def test_sync_resolve_keep_server_preserves_server_state(client):
    headers = signup_and_login(client, "slice7-keep-server@example.com")
    warehouse_id = create_warehouse(client, headers)
    box_id = create_box(client, headers, warehouse_id)

    created_item = client.post(
        f"/api/warehouses/{warehouse_id}/items",
        json={"box_id": box_id, "name": "Socket Set"},
        headers=headers,
    )
    assert created_item.status_code == 201
    item_id = created_item.json()["id"]
    base_version = created_item.json()["version"]

    server_update = client.patch(
        f"/api/warehouses/{warehouse_id}/items/{item_id}",
        json={"name": "Socket Set Server"},
        headers=headers,
    )
    assert server_update.status_code == 200
    server_version = server_update.json()["version"]

    conflict_push = client.post(
        "/api/sync/push",
        json={
            "warehouse_id": warehouse_id,
            "device_id": "device-keep-server",
            "commands": [
                {
                    "command_id": str(uuid.uuid4()),
                    "type": "item.update",
                    "entity_id": item_id,
                    "base_version": base_version,
                    "payload": {"name": "Socket Set Client"},
                }
            ],
        },
        headers=headers,
    )
    assert conflict_push.status_code == 200
    conflict_id = conflict_push.json()["conflicts"][0]["id"]

    resolved = client.post(
        "/api/sync/resolve",
        json={
            "warehouse_id": warehouse_id,
            "conflict_id": conflict_id,
            "resolution": "keep_server",
        },
        headers=headers,
    )
    assert resolved.status_code == 200
    assert resolved.json()["conflict"]["status"] == "resolved"

    item_after = client.get(f"/api/warehouses/{warehouse_id}/items/{item_id}", headers=headers)
    assert item_after.status_code == 200
    assert item_after.json()["name"] == "Socket Set Server"
    assert item_after.json()["version"] == server_version


def test_sync_push_idempotency_skips_processed_command(client):
    headers = signup_and_login(client, "slice7-idempotent@example.com")
    warehouse_id = create_warehouse(client, headers)
    box_id = create_box(client, headers, warehouse_id)

    created_item = client.post(
        f"/api/warehouses/{warehouse_id}/items",
        json={"box_id": box_id, "name": "Tape"},
        headers=headers,
    )
    assert created_item.status_code == 201
    item_id = created_item.json()["id"]

    command_id = str(uuid.uuid4())
    payload = {
        "warehouse_id": warehouse_id,
        "device_id": "device-b",
        "commands": [
            {
                "command_id": command_id,
                "type": "stock.adjust",
                "entity_id": item_id,
                "payload": {"delta": 1},
            }
        ],
    }

    first = client.post("/api/sync/push", json=payload, headers=headers)
    assert first.status_code == 200
    assert first.json()["applied_command_ids"] == [command_id]

    second = client.post("/api/sync/push", json=payload, headers=headers)
    assert second.status_code == 200
    assert second.json()["applied_command_ids"] == []
    assert command_id in second.json()["skipped_command_ids"]
