from pathlib import Path
from urllib.parse import urlparse

from sqlalchemy import delete
from sqlalchemy.orm import Session
from test_slice9_item_photo_draft import create_warehouse, signup_and_login

from app.core.config import settings
from app.db.session import engine
from app.models.membership import Membership


def test_private_media_requires_membership_and_stays_inside_warehouse(client, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "media_root", str(tmp_path))
    owner = signup_and_login(client, "media-owner@example.com")
    outsider = signup_and_login(client, "media-outsider@example.com")
    warehouse_id = create_warehouse(client, owner)
    other_id = create_warehouse(client, outsider)
    upload = client.post(
        "/api/photos/upload", params={"warehouse_id": warehouse_id},
        files={"file": ("photo.png", b"image", "image/png")}, headers=owner,
    )
    assert upload.status_code == 201
    old_path = urlparse(upload.json()["photo_url"]).path
    path = old_path.replace("/media/", "/api/private-media/")
    assert client.get(old_path, headers=owner).status_code == 404
    assert client.get(path).status_code == 401
    assert client.get(path, headers=outsider).status_code == 403
    allowed = client.get(path, headers=owner)
    assert allowed.status_code == 200 and allowed.content == b"image"
    assert allowed.headers["cache-control"] == "private, no-cache, must-revalidate"
    assert "authorization" in {value.strip().lower() for value in allowed.headers["vary"].split(",")}
    etag = allowed.headers["etag"]
    revalidated = client.get(path, headers={**owner, "If-None-Match": etag})
    assert revalidated.status_code == 304
    assert revalidated.content == b""
    assert revalidated.headers["etag"] == etag
    assert revalidated.headers["cache-control"] == "private, no-cache, must-revalidate"
    assert client.get(path.replace(warehouse_id, other_id), headers=outsider).status_code == 404
    legacy = client.get(old_path, headers=owner)
    assert legacy.status_code == 404
    assert legacy.headers["cache-control"] == "private, no-store"

    variant_dir = tmp_path / warehouse_id / "items" / "variants"
    variant_dir.mkdir(parents=True)
    (variant_dir / "thumb.png").write_bytes(b"thumbnail")
    box = client.post(f"/api/warehouses/{warehouse_id}/boxes", json={"name": "Photo owner"}, headers=owner)
    assert box.status_code == 201
    referenced_variant_url = f"/media/{warehouse_id}/items/variants/thumb.png"
    item = client.post(
        f"/api/warehouses/{warehouse_id}/items",
        json={"box_id": box.json()["id"], "name": "Variant photo", "photo_url": referenced_variant_url},
        headers=owner,
    )
    assert item.status_code == 201
    variant = client.get(
        f"/api/private-media/{warehouse_id}/items/variants/thumb.png", headers=owner,
    )
    assert variant.status_code == 200 and variant.content == b"thumbnail"
    variant_path = f"/api/private-media/{warehouse_id}/items/variants/thumb.png"
    old_variant_etag = variant.headers["etag"]
    (variant_dir / "thumb.png").write_bytes(b"updated thumbnail")
    updated_variant = client.get(
        variant_path,
        headers={**owner, "If-None-Match": old_variant_etag},
    )
    assert updated_variant.status_code == 200
    assert updated_variant.content == b"updated thumbnail"
    assert updated_variant.headers["etag"] != old_variant_etag
    assert client.get(
        variant_path, headers=outsider,
    ).status_code == 403
    outside = tmp_path / "outside.png"
    outside.write_bytes(b"outside")
    (variant_dir / "escape.png").symlink_to(outside)
    assert client.get(
        f"/api/private-media/{warehouse_id}/items/variants/escape.png", headers=owner,
    ).status_code == 404

    filename = Path(old_path).name
    missing = client.get(
        f"/api/private-media/{warehouse_id}/missing.png",
        headers=owner,
    )
    assert missing.status_code == 404
    assert missing.headers["cache-control"] == "private, no-store"
    for candidate in (
        f"/api/private-media/{warehouse_id}/missing.png",
        f"/api/private-media/{warehouse_id}/items/%2e%2e/{filename}",
        f"/api/private-media/{warehouse_id}/intake/%2e%2e/{filename}",
        f"/api/private-media/{warehouse_id}/items/%2e%2e/%2e%2e/{other_id}/{filename}",
    ):
        assert client.get(candidate, headers=owner).status_code != 200

    with Session(engine) as db:
        db.execute(delete(Membership).where(Membership.warehouse_id == warehouse_id))
        db.commit()
    revoked = client.get(path, headers={**owner, "If-None-Match": etag})
    assert revoked.status_code == 403
    assert revoked.headers["cache-control"] == "private, no-store"


def test_upload_limit_exact_boundary_and_cleanup(client, tmp_path, monkeypatch):
    monkeypatch.setattr(settings, "media_root", str(tmp_path))
    owner = signup_and_login(client, "media-limit@example.com")
    warehouse_id = create_warehouse(client, owner)
    limit = 10 * 1024 * 1024
    accepted = client.post(
        "/api/photos/upload", params={"warehouse_id": warehouse_id},
        files={"file": ("photo.png", b"a" * limit, "image/png")}, headers=owner,
    )
    assert accepted.status_code == 201
    assert accepted.json()["size_bytes"] == limit
    rejected = client.post(
        "/api/photos/upload", params={"warehouse_id": warehouse_id},
        files={"file": ("photo.png", b"a" * (limit + 1), "image/png")}, headers=owner,
    )
    assert rejected.status_code == 400
    assert len(list((tmp_path / warehouse_id).iterdir())) == 1
