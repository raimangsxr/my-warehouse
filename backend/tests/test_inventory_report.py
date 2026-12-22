"""Inventory report API: authorization, warehouse isolation, scope, order, content and query count."""

from uuid import uuid4

from sqlalchemy import event
from test_warehouse_roles import create_warehouse, invite_and_accept, signup_and_login

from app.db.session import engine
from app.services.inventory_report import spanish_sort_key


def _box(client, headers, warehouse_id, name, parent=None, kind="normal"):
    response = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": name, "parent_box_id": parent, "kind": kind},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def _item(client, headers, warehouse_id, box_id, name, **extra):
    response = client.post(
        f"/api/warehouses/{warehouse_id}/items",
        json={"box_id": box_id, "name": name, **extra},
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()


def _report(client, headers, warehouse_id, **params):
    return client.get(f"/api/warehouses/{warehouse_id}/report", params=params, headers=headers)


def _medication(client, headers, warehouse_id, box_id, name, month, year):
    return _item(
        client,
        headers,
        warehouse_id,
        box_id,
        name,
        medication_box={
            "expiry_month": month,
            "expiry_year": year,
            "content_level": "mucho",
            "command_id": f"cmd-{uuid4().hex[:12]}",
        },
    )


def _add_medication_box(client, headers, warehouse_id, item_id, month, year, level="poco"):
    response = client.post(
        f"/api/warehouses/{warehouse_id}/items/{item_id}/medication-boxes",
        json={
            "expiry_month": month,
            "expiry_year": year,
            "content_level": level,
            "command_id": f"cmd-{uuid4().hex[:12]}",
        },
        headers=headers,
    )
    assert response.status_code == 201, response.text
    return response.json()["medication_box"]


def _build_inventory(client, headers, warehouse_id):
    taller = _box(client, headers, warehouse_id, "Taller")
    tornillos = _box(client, headers, warehouse_id, "Tornillos", parent=taller["id"])
    _box(client, headers, warehouse_id, "Vacía", parent=taller["id"])
    _item(client, headers, warehouse_id, taller["id"], "llave", description="Inglesa", tags=["metal"],
          aliases=["llave inglesa"], highlight_note="Préstamo")
    alicates = _item(client, headers, warehouse_id, taller["id"], "Alicates")
    _item(client, headers, warehouse_id, tornillos["id"], "Tornillo M4")
    trashed = _item(client, headers, warehouse_id, taller["id"], "Martillo")
    assert client.delete(f"/api/warehouses/{warehouse_id}/items/{trashed['id']}", headers=headers).status_code == 200
    client.post(
        f"/api/warehouses/{warehouse_id}/items/{alicates['id']}/stock/adjust",
        json={"delta": 1, "command_id": f"cmd-{uuid4().hex[:12]}"},
        headers=headers,
    )
    client.post(
        f"/api/warehouses/{warehouse_id}/items/{alicates['id']}/favorite",
        json={"is_favorite": True},
        headers=headers,
    )
    return taller, tornillos


def test_spanish_sort_key_orders_case_accents_and_enye():
    names = ["llave", "Ñu", "nube", "Alicates", "árbol", "Zapato", "oso"]
    assert sorted(names, key=spanish_sort_key) == ["Alicates", "árbol", "llave", "nube", "Ñu", "oso", "Zapato"]


def test_administrator_gets_warehouse_report_in_tree_order(client):
    headers = signup_and_login(client, "report-admin@example.com")
    warehouse = create_warehouse(client, headers, name="Almacén central")
    _build_inventory(client, headers, warehouse["id"])

    response = _report(client, headers, warehouse["id"])

    assert response.status_code == 200, response.text
    assert response.headers["cache-control"] == "private, no-store"
    report = response.json()
    assert report["warehouse"] == {"id": warehouse["id"], "name": "Almacén central"}
    assert report["scope"]["kind"] == "warehouse"
    assert report["generated_by"] == "report-admin"
    assert report["generated_at"]

    paths = [box["path"] for box in report["boxes"]]
    assert paths[0] and report["boxes"][0]["is_inbound"] is True
    assert paths[1:] == [["Taller"], ["Taller", "Tornillos"], ["Taller", "Vacía"]]
    assert [box["depth"] for box in report["boxes"][1:]] == [0, 1, 1]

    taller = report["boxes"][1]
    assert [item["name"] for item in taller["items"]] == ["Alicates", "llave"]
    alicates, llave = taller["items"]
    assert alicates["stock"] == 2
    assert llave["description"] == "Inglesa"
    assert llave["highlight_note"] == "Préstamo"
    assert llave["tags"] == ["metal"]
    for forbidden in ("aliases", "is_favorite", "stock_movements", "deleted_at"):
        assert forbidden not in llave
    # Same key sets as asserted in frontend/src/app/services/report.service.spec.ts.
    assert sorted(report) == ["boxes", "generated_at", "generated_by", "scope", "summary", "warehouse"]
    assert sorted(taller) == ["depth", "id", "is_inbound", "items", "kind", "name", "path"]
    assert sorted(llave) == [
        "created_at", "description", "highlight_note", "id", "medication_boxes", "name", "photo_url", "stock",
        "tags", "updated_at",
    ]
    assert sorted(report["scope"]) == ["box", "include_subboxes", "kind"]
    assert report["boxes"][3]["items"] == []
    assert report["summary"] == {"box_count": 4, "item_count": 3, "total_units": 4}


def test_box_report_with_and_without_subboxes(client):
    headers = signup_and_login(client, "report-box@example.com")
    warehouse = create_warehouse(client, headers)
    taller, _tornillos = _build_inventory(client, headers, warehouse["id"])

    full = _report(client, headers, warehouse["id"], box_id=taller["id"]).json()
    assert full["scope"]["kind"] == "box"
    assert full["scope"]["include_subboxes"] is True
    assert full["scope"]["box"]["path"] == ["Taller"]
    assert full["scope"]["box"]["short_code"] == taller["short_code"]
    assert full["scope"]["box"]["qr_token"] == taller["qr_token"]
    assert [box["name"] for box in full["boxes"]] == ["Taller", "Tornillos", "Vacía"]
    assert full["summary"] == {"box_count": 3, "item_count": 3, "total_units": 4}

    direct = _report(client, headers, warehouse["id"], box_id=taller["id"], include_subboxes="false").json()
    assert direct["scope"]["include_subboxes"] is False
    assert [box["name"] for box in direct["boxes"]] == ["Taller"]
    assert direct["summary"] == {"box_count": 1, "item_count": 2, "total_units": 3}


def test_medication_report_lists_available_physical_boxes_by_expiry(client):
    headers = signup_and_login(client, "report-med@example.com")
    warehouse = create_warehouse(client, headers)
    botiquin = _box(client, headers, warehouse["id"], "Botiquín", kind="medication")
    item = _medication(client, headers, warehouse["id"], botiquin["id"], "Ibuprofeno", 5, 2030)
    expired = _add_medication_box(client, headers, warehouse["id"], item["id"], 1, 2020)
    removed = _add_medication_box(client, headers, warehouse["id"], item["id"], 3, 2028)
    removal = client.post(
        f"/api/warehouses/{warehouse['id']}/items/{item['id']}/medication-boxes/{removed['id']}/remove",
        json={"command_id": f"cmd-{uuid4().hex[:12]}"},
        headers=headers,
    )
    assert removal.status_code == 200, removal.text

    report = _report(client, headers, warehouse["id"], box_id=botiquin["id"]).json()

    [medication] = report["boxes"][0]["items"]
    assert medication["stock"] == 2
    assert [(mb["expiry_month"], mb["expiry_year"]) for mb in medication["medication_boxes"]] == [(1, 2020), (5, 2030)]
    assert medication["medication_boxes"][0]["id"] == expired["id"]
    assert medication["medication_boxes"][0]["content_level"] == "poco"
    assert report["scope"]["box"]["kind"] == "medication"


def test_contributor_and_outsider_cannot_generate_reports(client):
    owner = signup_and_login(client, "report-owner@example.com")
    contributor = signup_and_login(client, "report-contributor@example.com")
    outsider = signup_and_login(client, "report-outsider@example.com")
    warehouse = create_warehouse(client, owner)
    invite_and_accept(client, warehouse["id"], owner, contributor, "report-contributor@example.com")
    box = _box(client, owner, warehouse["id"], "Privada")

    assert _report(client, contributor, warehouse["id"]).status_code == 403
    assert _report(client, contributor, warehouse["id"], box_id=box["id"]).status_code == 403
    denied = _report(client, outsider, warehouse["id"], box_id=box["id"])
    assert denied.status_code == 403
    assert "Privada" not in denied.text
    assert client.get(f"/api/warehouses/{warehouse['id']}/report").status_code == 401


def test_box_from_other_warehouse_missing_or_trashed_is_not_found(client):
    headers = signup_and_login(client, "report-isolation@example.com")
    first = create_warehouse(client, headers, name="Uno")
    second = create_warehouse(client, headers, name="Dos")
    foreign = _box(client, headers, second["id"], "Ajena")
    trashed = _box(client, headers, first["id"], "Borrada")
    deleted = client.request(
        "DELETE", f"/api/warehouses/{first['id']}/boxes/{trashed['id']}", json={"force": True}, headers=headers
    )
    assert deleted.status_code == 200

    for box_id in (foreign["id"], trashed["id"], str(uuid4())):
        response = _report(client, headers, first["id"], box_id=box_id)
        assert response.status_code == 404
        assert response.json()["detail"] == "Box not found"

    report = _report(client, headers, first["id"]).json()
    assert all(box["name"] not in {"Ajena", "Borrada"} for box in report["boxes"])


def test_report_query_count_does_not_grow_with_items(client):
    headers = signup_and_login(client, "report-queries@example.com")
    warehouse = create_warehouse(client, headers)
    box = _box(client, headers, warehouse["id"], "Lote")
    _item(client, headers, warehouse["id"], box["id"], "Primero")

    def count_queries() -> int:
        statements: list[str] = []

        def record(_conn, _cursor, statement, *_args):
            statements.append(statement)

        event.listen(engine, "before_cursor_execute", record)
        try:
            assert _report(client, headers, warehouse["id"]).status_code == 200
        finally:
            event.remove(engine, "before_cursor_execute", record)
        return len(statements)

    baseline = count_queries()
    for index in range(8):
        other = _box(client, headers, warehouse["id"], f"Sub {index}", parent=box["id"])
        _item(client, headers, warehouse["id"], other["id"], f"Artículo {index}")
    assert count_queries() == baseline
