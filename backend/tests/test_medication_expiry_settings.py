from sqlalchemy import select
from sqlalchemy.orm import Session
from test_warehouse_roles import create_warehouse, invite_and_accept, signup_and_login

from app.db.session import engine
from app.models.activity_event import ActivityEvent
from app.models.medication_expiry_setting import MedicationExpirySetting
from app.models.user import User


def test_medication_expiry_settings_defaults_and_admin_update_are_isolated(client):
    owner_headers = signup_and_login(client, "expiry-settings-owner@example.com")
    second_owner_headers = signup_and_login(client, "expiry-settings-second@example.com")
    warehouse = create_warehouse(client, owner_headers, "Avisos WH")
    second_warehouse = create_warehouse(client, second_owner_headers, "Otro WH")
    warehouse_id = warehouse["id"]

    initial = client.get(
        "/api/settings/medication-expiry",
        params={"warehouse_id": warehouse_id},
        headers=owner_headers,
    )
    assert initial.status_code == 200
    assert initial.json() == {
        "warehouse_id": warehouse_id,
        "day_of_month": 1,
        "hour_of_day": 2,
        "smtp_configured": False,
        "updated_by": None,
    }

    updated = client.put(
        "/api/settings/medication-expiry",
        params={"warehouse_id": warehouse_id},
        json={"day_of_month": 12, "hour_of_day": 19},
        headers=owner_headers,
    )
    assert updated.status_code == 200
    assert updated.json()["day_of_month"] == 12
    assert updated.json()["hour_of_day"] == 19

    unchanged = client.get(
        "/api/settings/medication-expiry",
        params={"warehouse_id": second_warehouse["id"]},
        headers=second_owner_headers,
    )
    assert unchanged.status_code == 200
    assert (unchanged.json()["day_of_month"], unchanged.json()["hour_of_day"]) == (1, 2)

    with Session(bind=engine) as db:
        setting = db.get(MedicationExpirySetting, warehouse_id)
        user = db.scalar(select(User).where(User.email == "expiry-settings-owner@example.com"))
        event = db.scalar(
            select(ActivityEvent).where(
                ActivityEvent.warehouse_id == warehouse_id,
                ActivityEvent.event_type == "settings.medication_expiry.updated",
            )
        )
        assert setting is not None and setting.updated_by == user.id
        assert event is not None and event.actor_user_id == user.id
        assert event.entity_id == warehouse_id
        assert event.metadata_json == {"day_of_month": 12, "hour_of_day": 19}


def test_medication_expiry_settings_reject_invalid_schedule_values(client):
    owner_headers = signup_and_login(client, "expiry-settings-range@example.com")
    warehouse = create_warehouse(client, owner_headers, "Rangos")
    endpoint = "/api/settings/medication-expiry"

    for payload in (
        {"day_of_month": 0, "hour_of_day": 2},
        {"day_of_month": 29, "hour_of_day": 2},
        {"day_of_month": 1, "hour_of_day": -1},
        {"day_of_month": 1, "hour_of_day": 24},
    ):
        response = client.put(
            endpoint,
            params={"warehouse_id": warehouse["id"]},
            json=payload,
            headers=owner_headers,
        )
        assert response.status_code == 422

    with Session(bind=engine) as db:
        assert db.get(MedicationExpirySetting, warehouse["id"]) is None
        assert db.scalar(
            select(ActivityEvent.id).where(
                ActivityEvent.warehouse_id == warehouse["id"],
                ActivityEvent.event_type == "settings.medication_expiry.updated",
            )
        ) is None


def test_only_warehouse_administrators_can_view_or_update_medication_expiry_settings(client):
    owner_headers = signup_and_login(client, "expiry-settings-admin@example.com")
    contributor_headers = signup_and_login(client, "expiry-settings-contributor@example.com")
    outsider_headers = signup_and_login(client, "expiry-settings-outsider@example.com")
    warehouse = create_warehouse(client, owner_headers, "Privado")
    invite_and_accept(
        client,
        warehouse["id"],
        owner_headers,
        contributor_headers,
        "expiry-settings-contributor@example.com",
    )
    endpoint = "/api/settings/medication-expiry"
    params = {"warehouse_id": warehouse["id"]}

    for headers in (contributor_headers, outsider_headers):
        denied_get = client.get(endpoint, params=params, headers=headers)
        denied_put = client.put(
            endpoint,
            params=params,
            json={"day_of_month": 5, "hour_of_day": 8},
            headers=headers,
        )
        assert denied_get.status_code == denied_put.status_code == 403
        assert denied_get.json() == denied_put.json()
        assert "day_of_month" not in denied_get.text
        assert "hour_of_day" not in denied_get.text

    still_default = client.get(endpoint, params=params, headers=owner_headers)
    assert still_default.status_code == 200
    assert (still_default.json()["day_of_month"], still_default.json()["hour_of_day"]) == (1, 2)


def test_medication_expiry_settings_expose_smtp_readiness_without_secrets(client):
    owner_headers = signup_and_login(client, "expiry-settings-smtp@example.com")
    warehouse = create_warehouse(client, owner_headers, "SMTP")
    settings_url = "/api/settings/medication-expiry"

    smtp = client.put(
        "/api/settings/smtp",
        params={"warehouse_id": warehouse["id"]},
        json={
            "host": "mail.example.com",
            "port": 587,
            "username": None,
            "password": None,
            "encryption_mode": "starttls",
            "from_address": "warehouse@example.com",
            "from_name": "Warehouse",
        },
        headers=owner_headers,
    )
    assert smtp.status_code == 200

    status = client.get(
        settings_url,
        params={"warehouse_id": warehouse["id"]},
        headers=owner_headers,
    )
    assert status.status_code == 200
    assert status.json()["smtp_configured"] is True
    assert "password" not in status.json()
