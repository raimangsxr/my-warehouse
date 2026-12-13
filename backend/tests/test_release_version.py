from app.core.config import Settings, settings


def test_version_endpoint_uses_configured_app_version(client, monkeypatch):
    monkeypatch.setenv("APP_VERSION", "0.9.1")
    configured_version = Settings(_env_file=None).app_version
    assert configured_version == "0.9.1"

    monkeypatch.setattr(settings, "app_version", configured_version)
    response = client.get("/version")

    assert response.status_code == 200
    assert response.json() == {"version": "0.9.1"}


def test_version_endpoint_defaults_to_dev(client, monkeypatch):
    monkeypatch.delenv("APP_VERSION", raising=False)
    default_version = Settings(_env_file=None).app_version
    assert default_version == "dev"

    monkeypatch.setattr(settings, "app_version", default_version)
    response = client.get("/version")

    assert response.status_code == 200
    assert response.json() == {"version": "dev"}


def test_health_response_is_unchanged(client):
    response = client.get("/health")

    assert response.status_code == 200
    assert response.json() == {"status": "ok"}
