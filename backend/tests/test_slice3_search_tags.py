def auth_headers(client):
    client.post(
        "/api/auth/signup",
        json={"email": "slice3@example.com", "password": "password123", "display_name": "Slice3"},
    )
    login_res = client.post(
        "/api/auth/login",
        json={"email": "slice3@example.com", "password": "password123"},
    )
    token = login_res.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


def create_warehouse(client, headers):
    res = client.post("/api/warehouses", json={"name": "Main"}, headers=headers)
    return res.json()["id"]


def create_box(client, headers, warehouse_id, name, parent_box_id=None):
    payload = {"name": name}
    if parent_box_id is not None:
        payload["parent_box_id"] = parent_box_id
    res = client.post(f"/api/warehouses/{warehouse_id}/boxes", json=payload, headers=headers)
    return res.json()


def create_item(client, headers, warehouse_id, payload):
    res = client.post(f"/api/warehouses/{warehouse_id}/items", json=payload, headers=headers)
    assert res.status_code == 201
    return res.json()


def test_search_relevance_path_and_tag_cloud(client):
    headers = auth_headers(client)
    warehouse_id = create_warehouse(client, headers)

    root = create_box(client, headers, warehouse_id, "Garage")
    shelf = create_box(client, headers, warehouse_id, "Shelf", root["id"])
    attic = create_box(client, headers, warehouse_id, "Attic")

    exact = create_item(
        client,
        headers,
        warehouse_id,
        {"box_id": shelf["id"], "name": "drill", "tags": ["tool"], "aliases": ["borer"]},
    )
    prefix = create_item(
        client,
        headers,
        warehouse_id,
        {"box_id": shelf["id"], "name": "drill bits", "tags": ["accessory"], "aliases": []},
    )
    alias_match = create_item(
        client,
        headers,
        warehouse_id,
        {"box_id": shelf["id"], "name": "Taladro pesado", "tags": ["power"], "aliases": ["drill-driver"]},
    )
    tag_match = create_item(
        client,
        headers,
        warehouse_id,
        {"box_id": shelf["id"], "name": "Perforador", "tags": ["drill"], "aliases": []},
    )
    path_only = create_item(
        client,
        headers,
        warehouse_id,
        {"box_id": attic["id"], "name": "Winter coat", "tags": ["season"], "aliases": []},
    )

    search = client.get(
        f"/api/warehouses/{warehouse_id}/items",
        params={"q": "drill"},
        headers=headers,
    )
    assert search.status_code == 200
    ids = [row["id"] for row in search.json()]
    assert ids[0] == exact["id"]
    assert ids[1] == prefix["id"]
    assert ids[2] == alias_match["id"]
    assert ids[3] == tag_match["id"]

    path_search = client.get(
        f"/api/warehouses/{warehouse_id}/items",
        params={"q": "attic"},
        headers=headers,
    )
    assert path_search.status_code == 200
    assert [row["id"] for row in path_search.json()] == [path_only["id"]]

    tag_filtered = client.get(
        f"/api/warehouses/{warehouse_id}/items",
        params={"tag": "drill"},
        headers=headers,
    )
    assert tag_filtered.status_code == 200
    assert [row["id"] for row in tag_filtered.json()] == [tag_match["id"]]

    cloud = client.get(f"/api/warehouses/{warehouse_id}/tags/cloud", headers=headers)
    assert cloud.status_code == 200
    cloud_rows = cloud.json()
    drill_entry = next((entry for entry in cloud_rows if entry["tag"] == "drill"), None)
    assert drill_entry is not None
    assert drill_entry["count"] == 1

    list_tags = client.get(f"/api/warehouses/{warehouse_id}/tags", headers=headers)
    assert list_tags.status_code == 200
    assert any(entry["name"] == "tool" for entry in list_tags.json())


def test_search_matches_all_terms_across_title_and_description(client):
    headers = auth_headers(client)
    warehouse_id = create_warehouse(client, headers)
    box = create_box(client, headers, warehouse_id, "Garage")

    title_match = create_item(
        client,
        headers,
        warehouse_id,
        {"box_id": box["id"], "name": "Luz Led de 40W y 3000K"},
    )
    split_match = create_item(
        client,
        headers,
        warehouse_id,
        {
            "box_id": box["id"],
            "name": "Bombilla LED",
            "description": "Compatible con lámparas de 40W",
        },
    )
    description_match = create_item(
        client,
        headers,
        warehouse_id,
        {"box_id": box["id"], "name": "Driver de luz", "description": "40W para LED"},
    )
    partial_match = create_item(
        client,
        headers,
        warehouse_id,
        {"box_id": box["id"], "name": "Panel LED", "description": "12W"},
    )

    for query in ("led 40w", "40w led"):
        response = client.get(
            f"/api/warehouses/{warehouse_id}/items",
            params={"q": query},
            headers=headers,
        )

        assert response.status_code == 200
        ids = [row["id"] for row in response.json()]
        assert ids[0] == title_match["id"]
        assert set(ids) == {title_match["id"], split_match["id"], description_match["id"]}
        assert partial_match["id"] not in ids


def test_search_ignores_vowel_accents_in_all_fields_and_preserves_enye(client):
    headers = auth_headers(client)
    warehouse_id = create_warehouse(client, headers)
    garage = create_box(client, headers, warehouse_id, "Garage")
    accent_box = create_box(client, headers, warehouse_id, "Café shelf")

    title_accent = create_item(
        client,
        headers,
        warehouse_id,
        {"box_id": garage["id"], "name": "Café de Colombia"},
    )
    title_plain = create_item(
        client,
        headers,
        warehouse_id,
        {"box_id": garage["id"], "name": "Cafe molido"},
    )
    alias_accent = create_item(
        client,
        headers,
        warehouse_id,
        {"box_id": garage["id"], "name": "Molinillo", "aliases": ["Café"]},
    )
    tag_accent = create_item(
        client,
        headers,
        warehouse_id,
        {"box_id": garage["id"], "name": "Taza", "tags": ["Café"]},
    )
    description_accent = create_item(
        client,
        headers,
        warehouse_id,
        {"box_id": garage["id"], "name": "Preparado", "description": "Café de especialidad"},
    )
    location_accent = create_item(
        client,
        headers,
        warehouse_id,
        {"box_id": garage["id"], "name": "Tarro", "physical_location": "Cajón de café"},
    )
    path_accent = create_item(
        client,
        headers,
        warehouse_id,
        {"box_id": accent_box["id"], "name": "Objeto almacenado"},
    )
    year_with_enye = create_item(
        client,
        headers,
        warehouse_id,
        {"box_id": garage["id"], "name": "Año Nuevo"},
    )
    year_without_enye = create_item(
        client,
        headers,
        warehouse_id,
        {"box_id": garage["id"], "name": "Ano Nuevo"},
    )

    for query in ("cafe", "café"):
        response = client.get(
            f"/api/warehouses/{warehouse_id}/items",
            params={"q": query},
            headers=headers,
        )

        assert response.status_code == 200
        assert {row["id"] for row in response.json()} == {
            title_accent["id"],
            title_plain["id"],
            alias_accent["id"],
            tag_accent["id"],
            description_accent["id"],
            location_accent["id"],
            path_accent["id"],
        }

    plain_enye_response = client.get(
        f"/api/warehouses/{warehouse_id}/items",
        params={"q": "ano"},
        headers=headers,
    )
    assert [row["id"] for row in plain_enye_response.json()] == [year_without_enye["id"]]

    enye_response = client.get(
        f"/api/warehouses/{warehouse_id}/items",
        params={"q": "año"},
        headers=headers,
    )
    assert [row["id"] for row in enye_response.json()] == [year_with_enye["id"]]
