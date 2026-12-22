from uuid import uuid4


def auth_headers(client):
    client.post(
        "/api/auth/signup",
        json={"email": "slice2@example.com", "password": "password123", "display_name": "Slice2"},
    )
    login_res = client.post(
        "/api/auth/login",
        json={"email": "slice2@example.com", "password": "password123"},
    )
    token = login_res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def create_warehouse(client, headers):
    res = client.post("/api/warehouses", json={"name": "Main"}, headers=headers)
    return res.json()["id"]


def test_boxes_tree_move_delete_restore(client):
    headers = auth_headers(client)
    warehouse_id = create_warehouse(client, headers)

    root_res = client.post(f"/api/warehouses/{warehouse_id}/boxes", json={}, headers=headers)
    assert root_res.status_code == 201
    root = root_res.json()
    assert root["name"].startswith("Caja")

    child_res = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": "Herramientas", "parent_box_id": root["id"]},
        headers=headers,
    )
    assert child_res.status_code == 201
    child = child_res.json()

    move_cycle = client.post(
        f"/api/warehouses/{warehouse_id}/boxes/{root['id']}/move",
        json={"new_parent_box_id": child["id"]},
        headers=headers,
    )
    assert move_cycle.status_code == 400

    soft_delete_without_force = client.request(
        "DELETE",
        f"/api/warehouses/{warehouse_id}/boxes/{root['id']}",
        json={"force": False},
        headers=headers,
    )
    assert soft_delete_without_force.status_code == 400

    soft_delete_force = client.request(
        "DELETE",
        f"/api/warehouses/{warehouse_id}/boxes/{root['id']}",
        json={"force": True},
        headers=headers,
    )
    assert soft_delete_force.status_code == 200

    restore_child_first = client.post(
        f"/api/warehouses/{warehouse_id}/boxes/{child['id']}/restore",
        headers=headers,
    )
    assert restore_child_first.status_code == 400

    restore_root = client.post(
        f"/api/warehouses/{warehouse_id}/boxes/{root['id']}/restore",
        headers=headers,
    )
    assert restore_root.status_code == 200


def test_medication_box_kind_is_immutable_and_hierarchy_is_homogeneous(client):
    headers = auth_headers(client)
    warehouse_id = create_warehouse(client, headers)
    normal_root = client.post(
        f"/api/warehouses/{warehouse_id}/boxes", json={"name": "Normal"}, headers=headers
    ).json()
    medication_root = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": "Medicamentos", "kind": "medication"},
        headers=headers,
    )
    assert medication_root.status_code == 201
    medication_root = medication_root.json()
    assert medication_root["kind"] == "medication"

    medication_child = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": "Estante", "parent_box_id": medication_root["id"], "kind": "medication"},
        headers=headers,
    )
    assert medication_child.status_code == 201
    medication_child = medication_child.json()

    rejected_child = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": "Incompatible", "parent_box_id": medication_root["id"]},
        headers=headers,
    )
    assert rejected_child.status_code == 400

    rejected_conversion = client.patch(
        f"/api/warehouses/{warehouse_id}/boxes/{normal_root['id']}",
        json={"kind": "medication"},
        headers=headers,
    )
    assert rejected_conversion.status_code == 422
    normal_after_conversion = client.get(
        f"/api/warehouses/{warehouse_id}/boxes/{normal_root['id']}", headers=headers
    )
    assert normal_after_conversion.json()["kind"] == "normal"

    normal_subtree = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": "Normal subtree", "parent_box_id": normal_root["id"]},
        headers=headers,
    ).json()
    rejected_move = client.post(
        f"/api/warehouses/{warehouse_id}/boxes/{normal_subtree['id']}/move",
        json={"new_parent_box_id": medication_root["id"]},
        headers=headers,
    )
    assert rejected_move.status_code == 400
    normal_after_move = client.get(
        f"/api/warehouses/{warehouse_id}/boxes/{normal_subtree['id']}", headers=headers
    )
    assert normal_after_move.json()["parent_box_id"] == normal_root["id"]

    medication_destination = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": "Otro estante", "kind": "medication"},
        headers=headers,
    ).json()
    allowed_move = client.post(
        f"/api/warehouses/{warehouse_id}/boxes/{medication_child['id']}/move",
        json={"new_parent_box_id": medication_destination["id"]},
        headers=headers,
    )
    assert allowed_move.status_code == 200
    assert allowed_move.json()["parent_box_id"] == medication_destination["id"]

    tree = client.get(f"/api/warehouses/{warehouse_id}/boxes/tree", headers=headers)
    assert tree.status_code == 200
    nodes = {node["box"]["id"]: node["box"] for node in tree.json()}
    assert nodes[medication_root["id"]]["kind"] == "medication"
    assert nodes[medication_destination["id"]]["kind"] == "medication"
    assert nodes[medication_child["id"]]["parent_box_id"] == medication_destination["id"]
    assert all(box["name"] != "Incompatible" for box in nodes.values())


def test_items_favorites_stock_and_batch(client, assert_item_search_document_current):
    headers = auth_headers(client)
    warehouse_id = create_warehouse(client, headers)

    box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": "Raiz"},
        headers=headers,
    ).json()
    box2 = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": "Destino"},
        headers=headers,
    ).json()

    item = client.post(
        f"/api/warehouses/{warehouse_id}/items",
        json={
            "box_id": box["id"],
            "name": "Taladro",
            "description": "Taladro inalambrico",
            "tags": ["herramienta"],
            "aliases": ["drill"],
        },
        headers=headers,
    )
    assert item.status_code == 201
    assert item.json()["stock"] == 1
    item_id = item.json()["id"]
    assert_item_search_document_current(item_id)

    updated_item = client.patch(
        f"/api/warehouses/{warehouse_id}/items/{item_id}",
        json={
            "name": "Taladro inalámbrico",
            "description": "Batería recargable",
            "tags": ["eléctrica"],
            "aliases": ["drill inalámbrico"],
            "physical_location": "Cajón superior",
        },
        headers=headers,
    )
    assert updated_item.status_code == 200
    assert "physical_location" not in updated_item.json()
    assert_item_search_document_current(item_id)

    fav = client.post(
        f"/api/warehouses/{warehouse_id}/items/{item_id}/favorite",
        json={"is_favorite": True},
        headers=headers,
    )
    assert fav.status_code == 200
    assert fav.json()["is_favorite"] is True

    command_id = str(uuid4())
    inc_stock = client.post(
        f"/api/warehouses/{warehouse_id}/items/{item_id}/stock/adjust",
        json={"delta": 1, "command_id": command_id},
        headers=headers,
    )
    assert inc_stock.status_code == 200
    assert inc_stock.json()["stock"] == 2

    # Same command_id should be idempotent.
    inc_stock_repeat = client.post(
        f"/api/warehouses/{warehouse_id}/items/{item_id}/stock/adjust",
        json={"delta": 1, "command_id": command_id},
        headers=headers,
    )
    assert inc_stock_repeat.status_code == 200
    assert inc_stock_repeat.json()["stock"] == 2

    move_batch = client.post(
        f"/api/warehouses/{warehouse_id}/items/batch",
        json={"item_ids": [item_id], "action": "move", "target_box_id": box2["id"]},
        headers=headers,
    )
    assert move_batch.status_code == 200

    item_after_move = client.get(
        f"/api/warehouses/{warehouse_id}/items/{item_id}",
        headers=headers,
    )
    assert item_after_move.json()["box_id"] == box2["id"]

    favorites = client.get(
        f"/api/warehouses/{warehouse_id}/items",
        params={"favorites_only": True},
        headers=headers,
    )
    assert favorites.status_code == 200
    assert len(favorites.json()) == 1

    delete_batch = client.post(
        f"/api/warehouses/{warehouse_id}/items/batch",
        json={"item_ids": [item_id], "action": "delete"},
        headers=headers,
    )
    assert delete_batch.status_code == 200

    hidden_list = client.get(f"/api/warehouses/{warehouse_id}/items", headers=headers)
    assert hidden_list.status_code == 200
    assert hidden_list.json() == []


def test_inbound_box_cannot_be_deleted(client):
    headers = auth_headers(client)
    warehouse_id = create_warehouse(client, headers)

    tree = client.get(f"/api/warehouses/{warehouse_id}/boxes/tree", headers=headers)
    assert tree.status_code == 200
    inbound = next(node for node in tree.json() if node["box"]["is_inbound"])

    delete_inbound = client.request(
        "DELETE",
        f"/api/warehouses/{warehouse_id}/boxes/{inbound['box']['id']}",
        json={"force": True},
        headers=headers,
    )
    assert delete_inbound.status_code == 400


def test_box_recursive_items_include_home_payload(client):
    headers = auth_headers(client)
    warehouse_id = create_warehouse(client, headers)

    parent_box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": "Herramientas"},
        headers=headers,
    ).json()
    child_box = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": "Electricas", "parent_box_id": parent_box["id"]},
        headers=headers,
    ).json()

    item_res = client.post(
        f"/api/warehouses/{warehouse_id}/items",
        json={
            "box_id": child_box["id"],
            "name": "Atornillador",
            "description": "Bateria 18V",
            "photo_url": "https://example.com/screwdriver.jpg",
            "tags": ["herramienta", "bateria"],
            "aliases": ["screwdriver"],
        },
        headers=headers,
    )
    assert item_res.status_code == 201
    item = item_res.json()

    fav_res = client.post(
        f"/api/warehouses/{warehouse_id}/items/{item['id']}/favorite",
        json={"is_favorite": True},
        headers=headers,
    )
    assert fav_res.status_code == 200

    recursive_res = client.get(
        f"/api/warehouses/{warehouse_id}/boxes/{parent_box['id']}/items",
        headers=headers,
    )
    assert recursive_res.status_code == 200
    rows = recursive_res.json()
    assert len(rows) == 1
    row = rows[0]

    assert row["id"] == item["id"]
    assert row["warehouse_id"] == warehouse_id
    assert row["box_id"] == child_box["id"]
    assert row["photo_url"] == "https://example.com/screwdriver.jpg"
    assert row["tags"] == ["herramienta", "bateria"]
    assert row["aliases"] == ["screwdriver"]
    assert row["is_favorite"] is True
    assert row["box_path_ids"] == [parent_box["id"], child_box["id"]]
    assert row["box_path"] == ["Herramientas", "Electricas"]
    assert row["box_is_inbound"] is False

    for query in ("TOR", "to"):
        filtered = client.get(
            f"/api/warehouses/{warehouse_id}/boxes/{parent_box['id']}/items",
            params={"q": query},
            headers=headers,
        )
        assert filtered.status_code == 200
        assert [candidate["id"] for candidate in filtered.json()] == [item["id"]]

    description_only = client.get(
        f"/api/warehouses/{warehouse_id}/boxes/{parent_box['id']}/items",
        params={"q": "bateria"},
        headers=headers,
    )
    assert description_only.status_code == 200
    assert [candidate["id"] for candidate in description_only.json()] == [item["id"]]
