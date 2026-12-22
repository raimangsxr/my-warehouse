import uuid


def signup_and_login(client, email: str) -> dict[str, str]:
    client.post(
        "/api/auth/signup",
        json={"email": email, "password": "password123", "display_name": email.split("@")[0]},
    )
    login = client.post("/api/auth/login", json={"email": email, "password": "password123"})
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def create_warehouse(client, headers, name: str) -> str:
    res = client.post("/api/warehouses", json={"name": name}, headers=headers)
    assert res.status_code == 201
    return res.json()["id"]


def create_box(client, headers, warehouse_id: str, name: str) -> str:
    res = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": name},
        headers=headers,
    )
    assert res.status_code == 201
    return res.json()["id"]


def test_export_import_roundtrip_between_warehouses(client, assert_item_search_document_current):
    headers = signup_and_login(client, "slice8-transfer@example.com")

    source_warehouse_id = create_warehouse(client, headers, "Source")
    source_box_id = create_box(client, headers, source_warehouse_id, "Source Box")
    box_location = client.patch(
        f"/api/warehouses/{source_warehouse_id}/boxes/{source_box_id}",
        json={"physical_location": "Box shelf 4"},
        headers=headers,
    )
    assert box_location.status_code == 200
    assert box_location.json()["physical_location"] == "Box shelf 4"

    created_item = client.post(
        f"/api/warehouses/{source_warehouse_id}/items",
        json={
            "box_id": source_box_id,
            "name": "LED Bulb",
            "description": "E27",
            "highlight_note": "Shelf blue",
            "physical_location": "Shelf 4",
            "tags": ["lighting"],
            "aliases": ["lamp"],
        },
        headers=headers,
    )
    assert created_item.status_code == 201
    source_item_id = created_item.json()["id"]

    stock = client.post(
        f"/api/warehouses/{source_warehouse_id}/items/{source_item_id}/stock/adjust",
        json={"delta": 1, "command_id": str(uuid.uuid4())},
        headers=headers,
    )
    assert stock.status_code == 200

    exported = client.get(f"/api/warehouses/{source_warehouse_id}/export", headers=headers)
    assert exported.status_code == 200
    snapshot = exported.json()
    assert snapshot["warehouse"]["name"] == "Source"
    assert len(snapshot["boxes"]) == 2
    assert len([box for box in snapshot["boxes"] if box["is_inbound"]]) == 1
    assert len(snapshot["items"]) == 1
    assert snapshot["items"][0]["highlight_note"] == "Shelf blue"
    assert "physical_location" not in snapshot["items"][0]
    assert len(snapshot["stock_movements"]) == 2
    snapshot["items"][0]["physical_location"] = "Legacy item shelf"

    old_target_warehouse_id = create_warehouse(client, headers, "Old export target")
    old_snapshot = {**snapshot, "items": [{key: value for key, value in snapshot["items"][0].items() if key != "highlight_note"}]}
    old_imported = client.post(
        f"/api/warehouses/{old_target_warehouse_id}/import",
        json=old_snapshot,
        headers=headers,
    )
    assert old_imported.status_code == 200
    old_items = client.get(f"/api/warehouses/{old_target_warehouse_id}/items", headers=headers)
    assert old_items.json()[0]["highlight_note"] is None

    target_warehouse_id = create_warehouse(client, headers, "Target")
    imported = client.post(
        f"/api/warehouses/{target_warehouse_id}/import",
        json=snapshot,
        headers=headers,
    )
    assert imported.status_code == 200
    imported_body = imported.json()
    assert imported_body["boxes_upserted"] == 2
    assert imported_body["items_upserted"] == 1
    assert imported_body["stock_movements_upserted"] == 2

    target_items = client.get(f"/api/warehouses/{target_warehouse_id}/items", headers=headers)
    assert target_items.status_code == 200
    items_body = target_items.json()
    assert len(items_body) == 1
    assert items_body[0]["name"] == "LED Bulb"
    assert items_body[0]["stock"] == 2
    assert items_body[0]["highlight_note"] == "Shelf blue"
    assert "physical_location" not in items_body[0]
    target_item_id = items_body[0]["id"]
    assert_item_search_document_current(target_item_id)

    target_boxes = client.get(f"/api/warehouses/{target_warehouse_id}/boxes/tree", headers=headers)
    assert target_boxes.status_code == 200
    boxes_payload = target_boxes.json()
    assert len(boxes_payload) == 3
    assert len([node for node in boxes_payload if node["box"]["is_inbound"]]) == 1
    imported_box = next(node["box"] for node in boxes_payload if node["box"]["name"] == "Source Box")
    assert imported_box["physical_location"] == "Box shelf 4"
