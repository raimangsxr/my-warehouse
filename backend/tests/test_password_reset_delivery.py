import logging
from urllib.parse import parse_qs, urlparse

import pytest

from app.api.v1.endpoints import auth as auth_endpoint
from app.core.config import Settings, settings
from app.services import smtp_mailer
from app.services.smtp_mailer import SMTPConfig, SMTPDeliveryError, system_smtp_config

RESET_EMAIL = "reset-delivery@example.com"


@pytest.fixture()
def system_smtp(monkeypatch):
    monkeypatch.setattr(settings, "system_smtp_host", "smtp.system.example")
    monkeypatch.setattr(settings, "system_smtp_from_address", "noreply@system.example")
    monkeypatch.setattr(settings, "system_smtp_from_name", "My Warehouse")
    monkeypatch.setattr(settings, "frontend_url", "https://warehouse.example/")
    deliveries: list[dict] = []

    def fake_send(config, *, to_email, subject, body):
        deliveries.append({"config": config, "to": to_email, "subject": subject, "body": body})

    monkeypatch.setattr(auth_endpoint, "send_smtp_message", fake_send)
    return deliveries


def _signup(client, email=RESET_EMAIL, password="password123"):
    res = client.post(
        "/api/auth/signup",
        json={"email": email, "password": password, "display_name": "Reset Delivery"},
    )
    assert res.status_code in (200, 201)


def _token_from(delivery: dict) -> str:
    url = next(line for line in delivery["body"].splitlines() if "/reset-password?" in line)
    parsed = urlparse(url.strip())
    assert parsed.scheme == "https" and parsed.netloc == "warehouse.example"
    assert parsed.path == "/reset-password"
    return parse_qs(parsed.query)["token"][0]


def test_system_smtp_configured_requires_host_and_from_address():
    assert Settings(system_smtp_host=None, system_smtp_from_address=None).system_smtp_configured is False
    assert Settings(system_smtp_host="smtp.example", system_smtp_from_address=" ").system_smtp_configured is False
    configured = Settings(
        system_smtp_host="smtp.example",
        system_smtp_from_address="noreply@example.com",
        system_smtp_username="mailer",
        system_smtp_password="secret",
        system_smtp_encryption="ssl",
        system_smtp_port=465,
    )
    assert configured.system_smtp_configured is True
    assert system_smtp_config(configured) == SMTPConfig(
        host="smtp.example",
        port=465,
        username="mailer",
        password="secret",
        encryption_mode="ssl",
        from_address="noreply@example.com",
        from_name=None,
    )
    assert system_smtp_config(Settings(system_smtp_host=None)) is None


def test_config_from_setting_decrypts_password(monkeypatch):
    monkeypatch.setattr(smtp_mailer, "decrypt_secret", lambda value: f"plain:{value}")

    class Setting:
        host = "smtp.wh.example"
        port = 587
        username = "user"
        password_encrypted = "cipher"
        encryption_mode = "starttls"
        from_address = "wh@example.com"
        from_name = "Garaje"

    config = smtp_mailer.smtp_config_from_setting(Setting())
    assert config.password == "plain:cipher"
    assert config.host == "smtp.wh.example"


def test_forgot_password_response_is_identical_for_known_and_unknown_email(client, system_smtp):
    _signup(client)
    known = client.post("/api/auth/forgot-password", json={"email": RESET_EMAIL})
    unknown = client.post("/api/auth/forgot-password", json={"email": "nobody@example.com"})

    assert known.status_code == unknown.status_code == 200
    assert known.json() == unknown.json()
    assert "reset_token" not in known.json()
    assert len(system_smtp) == 1
    assert system_smtp[0]["to"] == RESET_EMAIL


def test_reset_email_link_resets_password_and_token_is_single_use(client, system_smtp):
    _signup(client)
    client.post("/api/auth/forgot-password", json={"email": RESET_EMAIL})
    delivery = system_smtp[0]
    assert delivery["subject"] == "Restablece tu contraseña de My Warehouse"
    assert isinstance(delivery["config"], SMTPConfig)
    token = _token_from(delivery)

    reset = client.post("/api/auth/reset-password", json={"token": token, "new_password": "newpassword123"})
    assert reset.status_code == 200
    reused = client.post("/api/auth/reset-password", json={"token": token, "new_password": "otherpassword123"})
    assert reused.status_code == 400
    login = client.post("/api/auth/login", json={"email": RESET_EMAIL, "password": "newpassword123"})
    assert login.status_code == 200


def test_new_request_invalidates_previous_token(client, system_smtp):
    _signup(client)
    client.post("/api/auth/forgot-password", json={"email": RESET_EMAIL})
    client.post("/api/auth/forgot-password", json={"email": RESET_EMAIL})
    first, second = (_token_from(d) for d in system_smtp)

    old = client.post("/api/auth/reset-password", json={"token": first, "new_password": "newpassword123"})
    assert old.status_code == 400
    new = client.post("/api/auth/reset-password", json={"token": second, "new_password": "newpassword123"})
    assert new.status_code == 200


def test_delivery_failure_keeps_neutral_response_and_logs_without_secrets(client, system_smtp, monkeypatch, caplog):
    _signup(client)
    captured: list[str] = []

    def failing_send(config, *, to_email, subject, body):
        captured.append(body)
        raise SMTPDeliveryError("connection")

    monkeypatch.setattr(auth_endpoint, "send_smtp_message", failing_send)
    unknown = client.post("/api/auth/forgot-password", json={"email": "nobody@example.com"}).json()
    caplog.clear()
    with caplog.at_level(logging.DEBUG):
        res = client.post("/api/auth/forgot-password", json={"email": RESET_EMAIL})

    assert res.status_code == 200
    assert res.json() == unknown
    token = parse_qs(urlparse(next(line for line in captured[0].splitlines() if "token=" in line)).query)["token"][0]
    assert token not in caplog.text
    assert RESET_EMAIL not in caplog.text
    assert "failure=connection" in caplog.text


def test_unconfigured_system_smtp_sends_nothing_and_answers_neutrally(client, monkeypatch, caplog):
    monkeypatch.setattr(settings, "system_smtp_host", None)
    sent: list = []
    monkeypatch.setattr(auth_endpoint, "send_smtp_message", lambda *a, **k: sent.append(a))
    _signup(client)

    caplog.clear()
    with caplog.at_level(logging.DEBUG):
        res = client.post("/api/auth/forgot-password", json={"email": RESET_EMAIL})

    assert res.status_code == 200
    assert "reset_token" not in res.json()
    assert sent == []
    assert "system SMTP is not configured" in caplog.text
    assert RESET_EMAIL not in caplog.text
