import time
from base64 import b64decode
from pathlib import Path

from app.core.config import settings

SAMPLE_IMAGE_DATA_URL = (
    "data:image/png;base64,"
    "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO3JjNQAAAAASUVORK5CYII="
)


def signup_and_login(client, email: str) -> dict[str, str]:
    client.post(
        "/api/auth/signup",
        json={"email": email, "password": "password123", "display_name": email.split("@")[0]},
    )
    login = client.post("/api/auth/login", json={"email": email, "password": "password123"})
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def create_warehouse(client, headers) -> str:
    res = client.post("/api/warehouses", json={"name": "Intake WH"}, headers=headers)
    assert res.status_code == 201
    return res.json()["id"]


def create_box(client, headers, warehouse_id) -> str:
    res = client.post(
        f"/api/warehouses/{warehouse_id}/boxes",
        json={"name": "Caja destino"},
        headers=headers,
    )
    assert res.status_code == 201
    return res.json()["id"]


def wait_for_batch_detail(
    client,
    warehouse_id: str,
    batch_id: str,
    headers: dict[str, str],
    predicate,
    *,
    timeout_seconds: float = 3.0,
):
    deadline = time.time() + timeout_seconds
    last_payload = None
    while time.time() < deadline:
        response = client.get(
            f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}",
            headers=headers,
        )
        assert response.status_code == 200
        last_payload = response.json()
        if predicate(last_payload):
            return last_payload
        time.sleep(0.05)
    raise AssertionError(f"Timed out waiting for batch condition. Last payload: {last_payload}")


def test_intake_batch_full_lifecycle(client, assert_item_search_document_current):
    headers = signup_and_login(client, "slice10-intake@example.com")
    warehouse_id = create_warehouse(client, headers)
    box_id = create_box(client, headers, warehouse_id)

    created = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches",
        json={"target_box_id": box_id, "name": "Lote inicial"},
        headers=headers,
    )
    assert created.status_code == 201
    batch_id = created.json()["batch"]["id"]
    assert created.json()["batch"]["target_box_name"] == "Caja destino"

    png_bytes = b64decode(SAMPLE_IMAGE_DATA_URL.split(",", 1)[1])
    upload = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/photos",
        files=[
            ("files", ("a.png", png_bytes, "image/png")),
            ("files", ("b.png", png_bytes, "image/png")),
        ],
        headers=headers,
    )
    assert upload.status_code == 201
    assert upload.json()["uploaded_count"] == 2
    uploaded_drafts = upload.json()["drafts"]
    assert all(f"/media/{warehouse_id}/intake/{batch_id}/" in draft["photo_url"] for draft in uploaded_drafts)
    intake_dir = Path(settings.media_root) / warehouse_id / "intake" / batch_id
    assert intake_dir.exists() and intake_dir.is_dir()

    detail = wait_for_batch_detail(
        client,
        warehouse_id,
        batch_id,
        headers,
        lambda payload: len(payload["drafts"]) == 2 and payload["batch"]["status"] != "processing",
    )
    assert detail["batch"]["target_box_name"] == "Caja destino"
    drafts = detail["drafts"]
    assert len(drafts) == 2

    expected_quantities = {drafts[0]["id"]: 4, drafts[1]["id"]: 2}
    for draft in drafts:
        patch = client.patch(
            f"/api/warehouses/{warehouse_id}/intake/drafts/{draft['id']}",
            json={
                "name": draft.get("name") or "Articulo",  # fallback local
                "description": draft.get("description") or "Descripcion",
                "highlight_note": "Caja azul" if draft is drafts[0] else None,
                "tags": draft.get("tags") or ["inventario"],
                "aliases": draft.get("aliases") or ["articulo"],
                "quantity": expected_quantities[draft["id"]],
                "status": "ready",
            },
            headers=headers,
        )
        assert patch.status_code == 200
        assert patch.json()["status"] == "ready"
        assert patch.json()["quantity"] == expected_quantities[draft["id"]]

    commit = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/commit",
        json={"include_review": False},
        headers=headers,
    )
    assert commit.status_code == 200
    payload = commit.json()
    assert payload["created"] == 2
    assert payload["errors"] == 0
    assert payload["batch"]["status"] == "committed"

    items = client.get(f"/api/warehouses/{warehouse_id}/items", headers=headers)
    assert items.status_code == 200
    assert len(items.json()) == 2
    assert all(item["box_id"] == box_id for item in items.json())
    assert sorted(item["stock"] for item in items.json()) == [2, 4]
    assert all(item["photo_url"] for item in items.json())
    noted_item = next(item for item in items.json() if item["highlight_note"] == "Caja azul")
    assert all(f"/media/{warehouse_id}/items/" in item["photo_url"] for item in items.json())
    for item in items.json():
        assert_item_search_document_current(item["id"])
    note_search = client.get(
        f"/api/warehouses/{warehouse_id}/items",
        params={"q": "caja azul"},
        headers=headers,
    )
    assert [item["id"] for item in note_search.json()] == [noted_item["id"]]
    assert not intake_dir.exists()


def test_intake_allows_uploading_new_photos_after_batch_committed(client):
    headers = signup_and_login(client, "slice10-append-after-commit@example.com")
    warehouse_id = create_warehouse(client, headers)
    box_id = create_box(client, headers, warehouse_id)

    created = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches",
        json={"target_box_id": box_id, "name": "Lote incremental"},
        headers=headers,
    )
    assert created.status_code == 201
    batch_id = created.json()["batch"]["id"]

    png_bytes = b64decode(SAMPLE_IMAGE_DATA_URL.split(",", 1)[1])
    first_upload = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/photos",
        files=[("files", ("first.png", png_bytes, "image/png"))],
        headers=headers,
    )
    assert first_upload.status_code == 201
    first_draft_id = first_upload.json()["drafts"][0]["id"]

    mark_ready = client.patch(
        f"/api/warehouses/{warehouse_id}/intake/drafts/{first_draft_id}",
        json={
            "name": "Articulo inicial",
            "description": "Primer articulo",
            "tags": ["inicial", "inventario", "lote"],
            "aliases": ["primero"],
            "status": "ready",
        },
        headers=headers,
    )
    assert mark_ready.status_code == 200

    commit = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/commit",
        json={"include_review": False},
        headers=headers,
    )
    assert commit.status_code == 200
    assert commit.json()["batch"]["status"] == "committed"

    append_upload = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/photos",
        files=[("files", ("second.png", png_bytes, "image/png"))],
        headers=headers,
    )
    assert append_upload.status_code == 201
    append_payload = append_upload.json()
    assert append_payload["uploaded_count"] == 1
    assert append_payload["batch"]["status"] == "drafting"
    assert append_payload["drafts"][0]["status"] == "uploaded"


def test_committed_draft_quantity_updates_item_stock(client):
    headers = signup_and_login(client, "slice10-committed-quantity@example.com")
    warehouse_id = create_warehouse(client, headers)
    box_id = create_box(client, headers, warehouse_id)

    created = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches",
        json={"target_box_id": box_id, "name": "Lote cantidad commit"},
        headers=headers,
    )
    assert created.status_code == 201
    batch_id = created.json()["batch"]["id"]

    png_bytes = b64decode(SAMPLE_IMAGE_DATA_URL.split(",", 1)[1])
    upload = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/photos",
        files=[("files", ("quantity.png", png_bytes, "image/png"))],
        headers=headers,
    )
    assert upload.status_code == 201
    draft_id = upload.json()["drafts"][0]["id"]

    mark_ready = client.patch(
        f"/api/warehouses/{warehouse_id}/intake/drafts/{draft_id}",
        json={
            "name": "Caja de tornillos",
            "quantity": 3,
            "status": "ready",
        },
        headers=headers,
    )
    assert mark_ready.status_code == 200
    assert mark_ready.json()["quantity"] == 3

    commit = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/commit",
        json={"include_review": False},
        headers=headers,
    )
    assert commit.status_code == 200
    assert commit.json()["created"] == 1

    committed = client.patch(
        f"/api/warehouses/{warehouse_id}/intake/drafts/{draft_id}",
        json={"quantity": 5},
        headers=headers,
    )
    assert committed.status_code == 200
    assert committed.json()["status"] == "committed"
    assert committed.json()["quantity"] == 5
    assert committed.json()["committed_quantity"] == 5

    items = client.get(f"/api/warehouses/{warehouse_id}/items", headers=headers)
    assert items.status_code == 200
    assert len(items.json()) == 1
    assert items.json()[0]["stock"] == 5


def test_intake_processing_without_llm_fallback_sets_error(client):
    headers = signup_and_login(client, "slice10-no-llm@example.com")
    warehouse_id = create_warehouse(client, headers)
    box_id = create_box(client, headers, warehouse_id)

    created = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches",
        json={"target_box_id": box_id, "name": "Lote sin LLM"},
        headers=headers,
    )
    assert created.status_code == 201
    batch_id = created.json()["batch"]["id"]

    png_bytes = b64decode(SAMPLE_IMAGE_DATA_URL.split(",", 1)[1])
    upload = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/photos",
        files=[("files", ("no-llm.png", png_bytes, "image/png"))],
        headers=headers,
    )
    assert upload.status_code == 201

    start = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/start",
        json={"retry_errors": False},
        headers=headers,
    )
    assert start.status_code == 200

    detail = wait_for_batch_detail(
        client,
        warehouse_id,
        batch_id,
        headers,
        lambda payload: payload["drafts"][0]["status"] == "error",
    )
    drafts = detail["drafts"]
    assert len(drafts) == 1
    assert drafts[0]["status"] == "error"
    assert drafts[0]["llm_used"] is False
    assert "API key" in (drafts[0]["error_message"] or "")


def test_retry_errors_only_processes_error_drafts(client, monkeypatch):
    from app.services import intake_processing as intake_service

    headers = signup_and_login(client, "slice10-retry-errors@example.com")
    warehouse_id = create_warehouse(client, headers)
    box_id = create_box(client, headers, warehouse_id)

    created = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches",
        json={"target_box_id": box_id, "name": "Lote retry errores"},
        headers=headers,
    )
    assert created.status_code == 201
    batch_id = created.json()["batch"]["id"]

    png_bytes = b64decode(SAMPLE_IMAGE_DATA_URL.split(",", 1)[1])
    upload = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/photos",
        files=[
            ("files", ("retry-a.png", png_bytes, "image/png")),
            ("files", ("retry-b.png", png_bytes, "image/png")),
        ],
        headers=headers,
    )
    assert upload.status_code == 201
    drafts = upload.json()["drafts"]
    assert len(drafts) == 2

    error_draft_id = drafts[0]["id"]
    untouched_draft_id = drafts[1]["id"]

    mark_error = client.patch(
        f"/api/warehouses/{warehouse_id}/intake/drafts/{error_draft_id}",
        json={"status": "error"},
        headers=headers,
    )
    assert mark_error.status_code == 200
    assert mark_error.json()["status"] == "error"

    processed_calls = 0

    def fake_process_photo_url(**_kwargs):
        nonlocal processed_calls
        processed_calls += 1
        return {
            "name": "Articulo reprocesado",
            "description": "Reproceso de error.",
            "tags": ["reproceso", "inventario", "manual"],
            "aliases": ["retry"],
            "confidence": 0.9,
            "warnings": [],
            "llm_used": True,
        }

    monkeypatch.setattr(intake_service, "_process_photo_url", fake_process_photo_url)

    start_retry = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/start",
        json={"retry_errors": True},
        headers=headers,
    )
    assert start_retry.status_code == 200
    assert "secuencial" in start_retry.json()["message"].lower()

    detail = wait_for_batch_detail(
        client,
        warehouse_id,
        batch_id,
        headers,
        lambda payload: any(draft["id"] == error_draft_id and draft["status"] == "ready" for draft in payload["drafts"]),
    )
    detail_by_id = {draft["id"]: draft for draft in detail["drafts"]}
    assert detail_by_id[error_draft_id]["status"] == "ready"
    assert detail_by_id[untouched_draft_id]["status"] == "uploaded"
    assert processed_calls == 1


def test_intake_batch_requires_membership(client):
    owner_headers = signup_and_login(client, "slice10-owner@example.com")
    other_headers = signup_and_login(client, "slice10-other@example.com")

    warehouse_id = create_warehouse(client, owner_headers)
    box_id = create_box(client, owner_headers, warehouse_id)

    created = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches",
        json={"target_box_id": box_id},
        headers=owner_headers,
    )
    assert created.status_code == 201
    batch_id = created.json()["batch"]["id"]

    for method, url in [
        ("get", f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}"),
        ("post", f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/start"),
        ("post", f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/commit"),
    ]:
        if method == "get":
            response = client.get(url, headers=other_headers)
        else:
            response = client.post(url, json={}, headers=other_headers)
        assert response.status_code == 403


def test_intake_retry_uses_name_context_only_when_user_changes_suggested_name(client, monkeypatch):
    from app.services import intake_processing as intake_service

    headers = signup_and_login(client, "slice10-retry@example.com")
    warehouse_id = create_warehouse(client, headers)
    box_id = create_box(client, headers, warehouse_id)
    llm_put = client.put(
        "/api/settings/llm",
        params={"warehouse_id": warehouse_id},
        json={
            "provider": "gemini",
            "language": "es",
            "model_priority": [
                "gemini-3.1-flash-lite",
                "gemini-3-flash",
                "gemini-2.5-flash",
                "gemini-2.5-flash-lite",
            ],
            "api_key": "gemini-secret-key",
            "auto_tags_enabled": True,
            "auto_alias_enabled": True,
        },
        headers=headers,
    )
    assert llm_put.status_code == 200

    created = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches",
        json={"target_box_id": box_id, "name": "Lote retry"},
        headers=headers,
    )
    assert created.status_code == 201
    batch_id = created.json()["batch"]["id"]

    png_bytes = b64decode(SAMPLE_IMAGE_DATA_URL.split(",", 1)[1])
    suggested_name = "Taladro base"
    changed_name = "Taladro Bosch Professional"
    captured_calls: list[tuple[str | None, str | None]] = []

    def fake_generate(
        _image_data_url: str,
        *,
        context_name: str | None = None,
        context_description: str | None = None,
        **_kwargs,
    ):
        captured_calls.append((context_name, context_description))
        if len(captured_calls) == 1:
            return {
                "name": suggested_name,
                "description": "Herramienta electrica para perforar.",
                "tags": ["taladro", "herramienta", "bateria"],
                "aliases": ["drill", "taladro bateria"],
                "confidence": 0.95,
                "warnings": [],
                "llm_used": True,
            }
        if len(captured_calls) == 2:
            return {
                "name": "Nombre modelo ignorado",
                "description": "Descripcion recalculada con contexto.",
                "tags": ["taladro", "bosch", "profesional"],
                "aliases": ["drill", "bosch drill"],
                "confidence": 0.97,
                "warnings": [],
                "llm_used": True,
            }
        return {
            "name": suggested_name,
            "description": "Descripcion recalculada solo por imagen.",
            "tags": ["taladro", "herramienta", "cable"],
            "aliases": ["drill"],
            "confidence": 0.93,
            "warnings": [],
            "llm_used": True,
        }

    monkeypatch.setattr(intake_service, "generate_item_draft_from_photo", fake_generate)

    upload = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/photos",
        files=[("files", ("retry.png", png_bytes, "image/png"))],
        headers=headers,
    )
    assert upload.status_code == 201
    draft_id = upload.json()["drafts"][0]["id"]

    detail_initial = wait_for_batch_detail(
        client,
        warehouse_id,
        batch_id,
        headers,
        lambda payload: payload["drafts"][0]["status"] == "ready",
    )
    assert detail_initial["drafts"][0]["name"] == suggested_name

    requeue_changed_name = client.patch(
        f"/api/warehouses/{warehouse_id}/intake/drafts/{draft_id}",
        json={
            "name": changed_name,
            "description": "Taladro inalambrico 18V para pared.",
            "tags": ["taladro", "herramienta"],
            "aliases": ["drill"],
            "status": "uploaded",
        },
        headers=headers,
    )
    assert requeue_changed_name.status_code == 200

    start_with_changed_name = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/start",
        json={"retry_errors": False},
        headers=headers,
    )
    assert start_with_changed_name.status_code == 200

    detail_changed_name = wait_for_batch_detail(
        client,
        warehouse_id,
        batch_id,
        headers,
        lambda payload: payload["drafts"][0]["status"] == "ready" and payload["drafts"][0]["name"] == changed_name,
    )
    assert detail_changed_name["drafts"][0]["name"] == changed_name

    requeue_unchanged_name = client.patch(
        f"/api/warehouses/{warehouse_id}/intake/drafts/{draft_id}",
        json={
            "name": suggested_name,
            "status": "uploaded",
        },
        headers=headers,
    )
    assert requeue_unchanged_name.status_code == 200

    start_with_same_name = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/start",
        json={"retry_errors": False},
        headers=headers,
    )
    assert start_with_same_name.status_code == 200

    detail = wait_for_batch_detail(
        client,
        warehouse_id,
        batch_id,
        headers,
        lambda payload: payload["drafts"][0]["status"] == "ready",
    )
    assert detail["drafts"][0]["status"] == "ready"

    assert len(captured_calls) == 3
    assert captured_calls[0] == (None, None)  # initial proposal from image only
    assert captured_calls[1] == (changed_name, None)  # user changed suggested name -> name+photo
    assert captured_calls[2] == (None, None)  # user kept suggested name -> image only


def test_list_intake_batches_filters_open_and_only_mine(client):
    owner_headers = signup_and_login(client, "slice10-list-owner@example.com")
    warehouse_id = create_warehouse(client, owner_headers)
    box_id = create_box(client, owner_headers, warehouse_id)
    png_bytes = b64decode(SAMPLE_IMAGE_DATA_URL.split(",", 1)[1])

    committed_batch = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches",
        json={"target_box_id": box_id, "name": "Lote committed"},
        headers=owner_headers,
    )
    assert committed_batch.status_code == 201
    committed_batch_id = committed_batch.json()["batch"]["id"]

    upload_committed = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{committed_batch_id}/photos",
        files=[("files", ("committed.png", png_bytes, "image/png"))],
        headers=owner_headers,
    )
    assert upload_committed.status_code == 201
    committed_draft_id = upload_committed.json()["drafts"][0]["id"]

    patch_committed = client.patch(
        f"/api/warehouses/{warehouse_id}/intake/drafts/{committed_draft_id}",
        json={"name": "Producto committed", "status": "ready"},
        headers=owner_headers,
    )
    assert patch_committed.status_code == 200

    commit_committed = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{committed_batch_id}/commit",
        json={"include_review": False},
        headers=owner_headers,
    )
    assert commit_committed.status_code == 200
    assert commit_committed.json()["batch"]["status"] == "committed"

    open_owner = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches",
        json={"target_box_id": box_id, "name": "Lote owner abierto"},
        headers=owner_headers,
    )
    assert open_owner.status_code == 201
    open_owner_id = open_owner.json()["batch"]["id"]

    upload_owner = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{open_owner_id}/photos",
        files=[("files", ("owner.png", png_bytes, "image/png"))],
        headers=owner_headers,
    )
    assert upload_owner.status_code == 201

    other_headers = signup_and_login(client, "slice10-list-other@example.com")
    invite = client.post(
        f"/api/warehouses/{warehouse_id}/invites",
        json={"email": "slice10-list-other@example.com"},
        headers=owner_headers,
    )
    assert invite.status_code == 201
    token = invite.json()["invite_token"]
    accepted = client.post(f"/api/invites/{token}/accept", json={}, headers=other_headers)
    assert accepted.status_code == 200

    open_other = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches",
        json={"target_box_id": box_id, "name": "Lote other abierto"},
        headers=other_headers,
    )
    assert open_other.status_code == 201
    open_other_id = open_other.json()["batch"]["id"]

    list_default = client.get(f"/api/warehouses/{warehouse_id}/intake/batches", headers=owner_headers)
    assert list_default.status_code == 200
    default_ids = {batch["id"] for batch in list_default.json()}
    assert default_ids == {open_owner_id}

    list_all_open = client.get(
        f"/api/warehouses/{warehouse_id}/intake/batches?only_mine=false",
        headers=owner_headers,
    )
    assert list_all_open.status_code == 200
    all_open_ids = {batch["id"] for batch in list_all_open.json()}
    assert all_open_ids == {open_owner_id, open_other_id}

    list_owner_with_committed = client.get(
        f"/api/warehouses/{warehouse_id}/intake/batches?include_committed=true",
        headers=owner_headers,
    )
    assert list_owner_with_committed.status_code == 200
    owner_with_committed_ids = {batch["id"] for batch in list_owner_with_committed.json()}
    assert owner_with_committed_ids == {committed_batch_id, open_owner_id}


def test_delete_batch_removes_temporary_media_folder(client):
    headers = signup_and_login(client, "slice10-delete-temp@example.com")
    warehouse_id = create_warehouse(client, headers)
    box_id = create_box(client, headers, warehouse_id)

    created = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches",
        json={"target_box_id": box_id, "name": "Lote temporal"},
        headers=headers,
    )
    assert created.status_code == 201
    batch_id = created.json()["batch"]["id"]

    png_bytes = b64decode(SAMPLE_IMAGE_DATA_URL.split(",", 1)[1])
    upload = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/photos",
        files=[("files", ("temp.png", png_bytes, "image/png"))],
        headers=headers,
    )
    assert upload.status_code == 201

    batch_dir = Path(settings.media_root) / warehouse_id / "intake" / batch_id
    assert batch_dir.exists()

    deleted = client.delete(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}",
        headers=headers,
    )
    assert deleted.status_code == 200
    assert not batch_dir.exists()


def test_reprocess_draft_modes_photo_vs_name_context(client, monkeypatch):
    from app.services import intake_processing as intake_service

    headers = signup_and_login(client, "slice10-draft-reprocess@example.com")
    warehouse_id = create_warehouse(client, headers)
    box_id = create_box(client, headers, warehouse_id)
    llm_put = client.put(
        "/api/settings/llm",
        params={"warehouse_id": warehouse_id},
        json={
            "provider": "gemini",
            "language": "es",
            "model_priority": [
                "gemini-3.1-flash-lite",
                "gemini-3-flash",
                "gemini-2.5-flash",
                "gemini-2.5-flash-lite",
            ],
            "api_key": "gemini-secret-key",
            "auto_tags_enabled": True,
            "auto_alias_enabled": True,
        },
        headers=headers,
    )
    assert llm_put.status_code == 200

    created = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches",
        json={"target_box_id": box_id, "name": "Lote reproceso draft"},
        headers=headers,
    )
    assert created.status_code == 201
    batch_id = created.json()["batch"]["id"]

    png_bytes = b64decode(SAMPLE_IMAGE_DATA_URL.split(",", 1)[1])
    captured_context_names: list[str | None] = []

    def fake_generate(
        _image_data_url: str,
        *,
        context_name: str | None = None,
        context_description: str | None = None,
        **_kwargs,
    ):
        captured_context_names.append(context_name)
        index = len(captured_context_names)
        return {
            "name": f"Nombre IA {index}",
            "description": "Descripcion IA",
            "tags": ["tag-a", "tag-b"],
            "aliases": ["alias-a"],
            "confidence": 0.91,
            "warnings": [],
            "llm_used": True,
        }

    monkeypatch.setattr(intake_service, "generate_item_draft_from_photo", fake_generate)

    upload = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/photos",
        files=[("files", ("draft-reprocess.png", png_bytes, "image/png"))],
        headers=headers,
    )
    assert upload.status_code == 201
    draft_id = upload.json()["drafts"][0]["id"]

    wait_for_batch_detail(
        client,
        warehouse_id,
        batch_id,
        headers,
        lambda payload: payload["drafts"][0]["status"] == "ready",
    )

    set_base_name = client.patch(
        f"/api/warehouses/{warehouse_id}/intake/drafts/{draft_id}",
        json={"name": "Nombre manual base", "status": "error"},
        headers=headers,
    )
    assert set_base_name.status_code == 200

    reprocess_photo = client.post(
        f"/api/warehouses/{warehouse_id}/intake/drafts/{draft_id}/reprocess",
        json={"mode": "photo"},
        headers=headers,
    )
    assert reprocess_photo.status_code == 200
    assert "solo foto" in reprocess_photo.json()["message"].lower()

    detail_photo = wait_for_batch_detail(
        client,
        warehouse_id,
        batch_id,
        headers,
        lambda payload: payload["drafts"][0]["status"] == "ready" and payload["drafts"][0]["name"] == "Nombre IA 2",
    )
    draft_after_photo = detail_photo["drafts"][0]
    assert draft_after_photo["status"] == "ready"
    assert draft_after_photo["name"] == "Nombre IA 2"
    assert captured_context_names[0] is None

    set_manual_name = client.patch(
        f"/api/warehouses/{warehouse_id}/intake/drafts/{draft_id}",
        json={"name": "Taladro manual 18V", "status": "error"},
        headers=headers,
    )
    assert set_manual_name.status_code == 200

    reprocess_name = client.post(
        f"/api/warehouses/{warehouse_id}/intake/drafts/{draft_id}/reprocess",
        json={"mode": "name"},
        headers=headers,
    )
    assert reprocess_name.status_code == 200
    assert "titulo" in reprocess_name.json()["message"].lower()

    detail_name = wait_for_batch_detail(
        client,
        warehouse_id,
        batch_id,
        headers,
        lambda payload: payload["drafts"][0]["status"] == "ready" and payload["drafts"][0]["name"] == "Taladro manual 18V",
    )
    draft_after_name = detail_name["drafts"][0]
    assert draft_after_name["status"] == "ready"
    assert draft_after_name["name"] == "Taladro manual 18V"
    assert captured_context_names[2] == "Taladro manual 18V"
    assert len(captured_context_names) == 3


def test_delete_draft_removes_temp_photo_and_draft_row(client):
    headers = signup_and_login(client, "slice10-delete-draft@example.com")
    warehouse_id = create_warehouse(client, headers)
    box_id = create_box(client, headers, warehouse_id)

    created = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches",
        json={"target_box_id": box_id, "name": "Lote borrar draft"},
        headers=headers,
    )
    assert created.status_code == 201
    batch_id = created.json()["batch"]["id"]

    png_bytes = b64decode(SAMPLE_IMAGE_DATA_URL.split(",", 1)[1])
    upload = client.post(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}/photos",
        files=[("files", ("delete-draft.png", png_bytes, "image/png"))],
        headers=headers,
    )
    assert upload.status_code == 201
    draft_id = upload.json()["drafts"][0]["id"]

    batch_dir = Path(settings.media_root) / warehouse_id / "intake" / batch_id
    assert batch_dir.exists()
    assert len(list(batch_dir.iterdir())) == 1

    deleted = client.delete(
        f"/api/warehouses/{warehouse_id}/intake/drafts/{draft_id}",
        headers=headers,
    )
    assert deleted.status_code == 200

    detail = client.get(
        f"/api/warehouses/{warehouse_id}/intake/batches/{batch_id}",
        headers=headers,
    )
    assert detail.status_code == 200
    assert detail.json()["drafts"] == []
    assert not batch_dir.exists()

    patch_deleted = client.patch(
        f"/api/warehouses/{warehouse_id}/intake/drafts/{draft_id}",
        json={"name": "No existe"},
        headers=headers,
    )
    assert patch_deleted.status_code == 404
