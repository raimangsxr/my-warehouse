from datetime import datetime
from uuid import uuid4
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session
from test_warehouse_roles import create_warehouse, invite_and_accept, signup_and_login

from app.db.session import engine
from app.models.box import Box
from app.models.item import Item
from app.models.medication_box import MedicationBox
from app.models.medication_expiry_delivery import MedicationExpiryDelivery
from app.models.medication_expiry_setting import MedicationExpirySetting
from app.models.smtp_setting import SMTPSetting
from app.models.user import User
from app.services import medication_expiry_notifications as notifications
from app.services.smtp_mailer import SMTPDeliveryError

JANUARY_2026 = datetime(2026, 1, 1, 2, 0, tzinfo=ZoneInfo("Europe/Madrid"))


def _user_id(email: str) -> str:
    with Session(bind=engine) as db:
        return db.scalar(select(User.id).where(User.email == email))


def _add_smtp(db: Session, warehouse_id: str, user_id: str) -> None:
    db.add(
        SMTPSetting(
            warehouse_id=warehouse_id,
            host="mail.example.test",
            port=587,
            username=None,
            password_encrypted=None,
            encryption_mode="starttls",
            from_address="warehouse@example.test",
            updated_by=user_id,
        )
    )


def _add_medication(
    db: Session,
    *,
    warehouse_id: str,
    created_by: str,
    name: str,
    shelf_name: str,
    expiries: list[tuple[int, int]],
    removed_indices: set[int] | None = None,
    deleted_item: bool = False,
    deleted_shelf: bool = False,
    removed_item_name: str | None = None,
) -> str:
    shelf_id = str(uuid4())
    medicine_box_id = str(uuid4())
    item_id = str(uuid4())
    shelf = Box(
        id=shelf_id,
        warehouse_id=warehouse_id,
        name=shelf_name,
        kind="normal",
        qr_token=str(uuid4()),
        short_code=f"S{uuid4().hex[:5].upper()}",
        deleted_at=JANUARY_2026 if deleted_shelf else None,
    )
    medicine_box = Box(
        id=medicine_box_id,
        warehouse_id=warehouse_id,
        parent_box_id=shelf_id,
        name="Medicamentos",
        kind="medication",
        qr_token=str(uuid4()),
        short_code=f"M{uuid4().hex[:5].upper()}",
    )
    item = Item(
        id=item_id,
        warehouse_id=warehouse_id,
        box_id=medicine_box_id,
        name=removed_item_name or name,
        deleted_at=JANUARY_2026 if deleted_item else None,
    )
    db.add_all([shelf, medicine_box, item])
    db.flush()
    for index, (month, year) in enumerate(expiries):
        db.add(
            MedicationBox(
                warehouse_id=warehouse_id,
                item_id=item_id,
                expiry_month=month,
                expiry_year=year,
                content_level="mucho",
                create_command_id=f"seed:{item_id}:{index}",
                created_by=created_by,
                removed_at=JANUARY_2026 if index in (removed_indices or set()) else None,
            )
        )
    return item_id


def test_classifies_current_next_and_overdue_months_across_years():
    classify = notifications.classify_expiry_month

    assert classify(1, 2026, 1, 2026) == "Caduca este mes"
    assert classify(2, 2026, 1, 2026) == "Caduca el mes que viene"
    assert classify(11, 2025, 1, 2026) == "Caducó hace 2 meses"
    assert classify(2, 2027, 1, 2026) is None
    assert classify(12, 2025, 1, 2026) == "Caducó hace 1 mes"


def test_sends_current_members_warehouse_scoped_summary_once_per_month(client, monkeypatch):
    owner_a_email = "expiry-notify-a@example.com"
    former_member_email = "expiry-notify-former@example.com"
    owner_b_email = "expiry-notify-b@example.com"
    owner_a_headers = signup_and_login(client, owner_a_email)
    former_member_headers = signup_and_login(client, former_member_email)
    owner_b_headers = signup_and_login(client, owner_b_email)
    warehouse_a = create_warehouse(client, owner_a_headers, "Almacén A")
    warehouse_b = create_warehouse(client, owner_b_headers, "Almacén B")
    invite_and_accept(
        client,
        warehouse_a["id"],
        owner_a_headers,
        former_member_headers,
        former_member_email,
    )
    former_member_id = _user_id(former_member_email)
    removed = client.delete(
        f"/api/warehouses/{warehouse_a['id']}/members/{former_member_id}",
        headers=owner_a_headers,
    )
    assert removed.status_code == 200

    owner_a_id = _user_id(owner_a_email)
    owner_b_id = _user_id(owner_b_email)
    with Session(bind=engine) as db:
        _add_smtp(db, warehouse_a["id"], owner_a_id)
        _add_smtp(db, warehouse_b["id"], owner_b_id)
        _add_medication(
            db,
            warehouse_id=warehouse_a["id"],
            created_by=owner_a_id,
            name="Analgésico",
            shelf_name="Estante A",
            expiries=[(1, 2026), (2, 2026), (11, 2025), (8, 2026), (1, 2026)],
            removed_indices={4},
        )
        _add_medication(
            db,
            warehouse_id=warehouse_a["id"],
            created_by=owner_a_id,
            name="Analgésico",
            shelf_name="Estante B",
            expiries=[(1, 2026)],
        )
        _add_medication(
            db,
            warehouse_id=warehouse_a["id"],
            created_by=owner_a_id,
            name="No debe salir",
            shelf_name="Papelera artículo",
            expiries=[(1, 2026)],
            deleted_item=True,
        )
        _add_medication(
            db,
            warehouse_id=warehouse_a["id"],
            created_by=owner_a_id,
            name="No debe salir por caja borrada",
            shelf_name="Papelera caja",
            expiries=[(1, 2026)],
            deleted_shelf=True,
        )
        _add_medication(
            db,
            warehouse_id=warehouse_b["id"],
            created_by=owner_b_id,
            name="Dato privado B",
            shelf_name="Estante B",
            expiries=[(1, 2026)],
        )
        db.commit()

    messages: list[tuple[str, str, str]] = []
    monkeypatch.setattr(
        notifications,
        "send_smtp_message",
        lambda _smtp, *, to_email, subject, body: messages.append((to_email, subject, body)),
    )
    with Session(bind=engine) as db:
        summary = notifications.process_due_warehouses(db, now=JANUARY_2026)
        assert summary.delivered == 2
        assert summary.attempted == 2

        repeated = notifications.process_due_warehouses(db, now=JANUARY_2026)
        assert repeated.delivered == 0
        assert repeated.attempted == 0
        assert repeated.skipped == 2

    assert {row[0] for row in messages} == {owner_a_email, owner_b_email}
    body_a = next(body for email, _subject, body in messages if email == owner_a_email)
    body_b = next(body for email, _subject, body in messages if email == owner_b_email)
    assert "Estante A > Medicamentos" in body_a
    assert "Estante B > Medicamentos" in body_a
    assert "Caduca este mes" in body_a
    assert "Caduca el mes que viene" in body_a
    assert "Caducó hace 2 meses" in body_a
    assert "No debe salir" not in body_a
    assert "Dato privado B" not in body_a
    assert "Dato privado B" in body_b
    assert "Analgésico" not in body_b
    assert former_member_email not in {email for email, _subject, _body in messages}

    with Session(bind=engine) as db:
        deliveries = db.scalars(
            select(MedicationExpiryDelivery).order_by(MedicationExpiryDelivery.warehouse_id)
        ).all()
        assert len(deliveries) == 2
        assert all(row.status == "delivered" and row.attempt_count == 1 for row in deliveries)


def test_empty_summary_does_not_send_or_create_delivery_rows(client, monkeypatch):
    email = "expiry-notify-empty@example.com"
    headers = signup_and_login(client, email)
    warehouse = create_warehouse(client, headers, "Sin vencimientos próximos")
    user_id = _user_id(email)
    with Session(bind=engine) as db:
        _add_smtp(db, warehouse["id"], user_id)
        _add_medication(
            db,
            warehouse_id=warehouse["id"],
            created_by=user_id,
            name="Futuro",
            shelf_name="Estante",
            expiries=[(3, 2027)],
        )
        db.commit()

    calls: list[str] = []
    monkeypatch.setattr(
        notifications,
        "send_smtp_message",
        lambda *_args, **_kwargs: calls.append("sent"),
    )
    with Session(bind=engine) as db:
        summary = notifications.process_due_warehouses(db, now=JANUARY_2026)

    assert summary.empty_warehouses == 1
    assert calls == []
    with Session(bind=engine) as db:
        assert db.scalar(select(MedicationExpiryDelivery.id)) is None


def test_overdue_box_repeats_monthly_with_updated_age_until_removed(client, monkeypatch):
    email = "expiry-notify-recurring@example.com"
    headers = signup_and_login(client, email)
    warehouse = create_warehouse(client, headers, "Aviso recurrente")
    user_id = _user_id(email)
    with Session(bind=engine) as db:
        _add_smtp(db, warehouse["id"], user_id)
        item_id = _add_medication(
            db,
            warehouse_id=warehouse["id"],
            created_by=user_id,
            name="Caja que caduca",
            shelf_name="Estante",
            expiries=[(1, 2026)],
        )
        db.commit()

    bodies: list[str] = []
    monkeypatch.setattr(
        notifications,
        "send_smtp_message",
        lambda _smtp, *, to_email, subject, body: bodies.append(body),
    )
    with Session(bind=engine) as db:
        january = notifications.process_due_warehouses(db, now=JANUARY_2026)
        february = notifications.process_due_warehouses(
            db,
            now=datetime(2026, 2, 1, 2, 0, tzinfo=ZoneInfo("Europe/Madrid")),
        )
        march = notifications.process_due_warehouses(
            db,
            now=datetime(2026, 3, 1, 2, 0, tzinfo=ZoneInfo("Europe/Madrid")),
        )
        physical_box = db.scalar(
            select(MedicationBox).where(MedicationBox.item_id == item_id)
        )
        physical_box.removed_at = datetime(2026, 3, 15, 12, 0, tzinfo=ZoneInfo("Europe/Madrid"))
        db.commit()
        april = notifications.process_due_warehouses(
            db,
            now=datetime(2026, 4, 1, 2, 0, tzinfo=ZoneInfo("Europe/Madrid")),
        )

    assert january.delivered == february.delivered == march.delivered == 1
    assert april.empty_warehouses == 1
    assert len(bodies) == 3
    assert "Caduca este mes" in bodies[0]
    assert "Caducó hace 1 mes" in bodies[1]
    assert "Caducó hace 2 meses" in bodies[2]
    with Session(bind=engine) as db:
        deliveries = db.scalars(select(MedicationExpiryDelivery)).all()
        assert {delivery.period for delivery in deliveries} == {"2026-01", "2026-02", "2026-03"}


def test_retry_sends_only_confirmed_failed_recipient(client, monkeypatch):
    owner_email = "expiry-notify-retry-owner@example.com"
    member_email = "expiry-notify-retry-member@example.com"
    owner_headers = signup_and_login(client, owner_email)
    member_headers = signup_and_login(client, member_email)
    warehouse = create_warehouse(client, owner_headers, "Reintentos")
    invite_and_accept(client, warehouse["id"], owner_headers, member_headers, member_email)
    owner_id = _user_id(owner_email)
    with Session(bind=engine) as db:
        _add_smtp(db, warehouse["id"], owner_id)
        _add_medication(
            db,
            warehouse_id=warehouse["id"],
            created_by=owner_id,
            name="Tratamiento",
            shelf_name="Estante",
            expiries=[(1, 2026)],
        )
        db.commit()

    calls: list[str] = []
    failed_recipient = member_email

    def fail_one_once(_smtp, *, to_email: str, subject: str, body: str) -> None:
        calls.append(to_email)
        if to_email == failed_recipient and calls.count(to_email) == 1:
            raise SMTPDeliveryError("delivery")

    monkeypatch.setattr(notifications, "send_smtp_message", fail_one_once)
    with Session(bind=engine) as db:
        first = notifications.process_due_warehouses(db, now=JANUARY_2026)
        second = notifications.process_due_warehouses(db, now=JANUARY_2026)

    assert first.delivered == 1 and first.failed == 1 and first.attempted == 2
    assert second.delivered == 1 and second.failed == 0 and second.attempted == 1
    assert calls.count(owner_email) == 1
    assert calls.count(member_email) == 2
    with Session(bind=engine) as db:
        deliveries = db.scalars(select(MedicationExpiryDelivery)).all()
        by_recipient = {row.recipient_user_id: row for row in deliveries}
        member_id = _user_id(member_email)
        owner_delivery = by_recipient[owner_id]
        member_delivery = by_recipient[member_id]
        assert (owner_delivery.status, owner_delivery.attempt_count) == ("delivered", 1)
        assert (member_delivery.status, member_delivery.attempt_count) == ("delivered", 2)
        assert member_delivery.last_error is None


@pytest.mark.parametrize(
    ("failure", "expected_category"),
    [
        ("timeout", "smtp:timeout"),
        ("connection", "smtp:connection"),
        ("configuration", "smtp:configuration"),
        ("unexpected", "smtp:unexpected"),
    ],
)
def test_smtp_failures_retry_until_default_attempt_limit(
    client, monkeypatch, caplog, failure, expected_category
):
    email = f"expiry-notify-{failure}@example.com"
    headers = signup_and_login(client, email)
    warehouse = create_warehouse(client, headers, "Reintento limitado")
    user_id = _user_id(email)
    with Session(bind=engine) as db:
        if failure != "configuration":
            _add_smtp(db, warehouse["id"], user_id)
        _add_medication(
            db,
            warehouse_id=warehouse["id"],
            created_by=user_id,
            name="Medicamento",
            shelf_name="Estante",
            expiries=[(1, 2026)],
        )
        db.commit()

    calls: list[str] = []

    def raise_smtp_failure(_smtp, *, to_email: str, subject: str, body: str) -> None:
        calls.append(to_email)
        if failure == "unexpected":
            raise RuntimeError("sensitive SMTP exception detail")
        raise SMTPDeliveryError(failure)

    monkeypatch.setattr(notifications, "send_smtp_message", raise_smtp_failure)
    with Session(bind=engine) as db:
        first = notifications.process_due_warehouses(db, now=JANUARY_2026)
        second = notifications.process_due_warehouses(db, now=JANUARY_2026)
        third = notifications.process_due_warehouses(db, now=JANUARY_2026)
        exhausted = notifications.process_due_warehouses(db, now=JANUARY_2026)

    assert first.failed == 1 and first.attempted == 1
    assert second.failed == third.failed == 1
    assert second.attempted == third.attempted == 1
    assert exhausted.skipped == 1 and exhausted.attempted == 0
    assert calls == ([] if failure == "configuration" else [email] * 3)
    with Session(bind=engine) as db:
        delivery = db.scalar(select(MedicationExpiryDelivery))
        assert delivery.status == "failed"
        assert delivery.last_error == expected_category
        assert delivery.attempt_count == 3
    assert "sensitive SMTP exception detail" not in caplog.text


def test_legacy_uncertain_delivery_can_retry_but_stays_deduplicated_after_success(client, monkeypatch):
    email = "expiry-notify-legacy-uncertain@example.com"
    headers = signup_and_login(client, email)
    warehouse = create_warehouse(client, headers, "Fallo previo incierto")
    user_id = _user_id(email)
    with Session(bind=engine) as db:
        _add_smtp(db, warehouse["id"], user_id)
        _add_medication(
            db,
            warehouse_id=warehouse["id"],
            created_by=user_id,
            name="Medicamento",
            shelf_name="Estante",
            expiries=[(1, 2026)],
        )
        db.add(
            MedicationExpiryDelivery(
                warehouse_id=warehouse["id"],
                recipient_user_id=user_id,
                period="2026-01",
                status="failed",
                attempt_count=1,
                last_error="smtp:uncertain",
            )
        )
        db.commit()

    calls: list[str] = []
    monkeypatch.setattr(
        notifications,
        "send_smtp_message",
        lambda _smtp, *, to_email, subject, body: calls.append(to_email),
    )
    with Session(bind=engine) as db:
        retry = notifications.process_due_warehouses(db, now=JANUARY_2026)
        repeated = notifications.process_due_warehouses(db, now=JANUARY_2026)

    assert retry.delivered == 1 and retry.attempted == 1
    assert repeated.skipped == 1 and repeated.attempted == 0
    assert calls == [email]
    with Session(bind=engine) as db:
        delivery = db.scalar(select(MedicationExpiryDelivery))
        assert delivery is not None
        assert (delivery.status, delivery.attempt_count, delivery.last_error) == (
            "delivered",
            2,
            None,
        )


@pytest.mark.parametrize("day,hour,expected", [(1, 2, True), (1, 3, False), (2, 0, False)])
def test_schedule_due_check_uses_local_month_day_and_hour(day, hour, expected):
    local_now = datetime(2026, 1, 1, 2, 0, tzinfo=ZoneInfo("Europe/Madrid"))
    setting = type("Schedule", (), {"day_of_month": day, "hour_of_day": hour})()

    assert notifications._warehouse_is_due(local_now, setting) is expected


def test_due_warehouse_selection_respects_default_and_changed_schedule(client, monkeypatch):
    default_email = "expiry-schedule-default@example.com"
    changed_email = "expiry-schedule-changed@example.com"
    future_email = "expiry-schedule-future@example.com"
    default_headers = signup_and_login(client, default_email)
    changed_headers = signup_and_login(client, changed_email)
    future_headers = signup_and_login(client, future_email)
    create_warehouse(client, default_headers, "Horario inicial")
    changed = create_warehouse(client, changed_headers, "Horario cambiado")
    future = create_warehouse(client, future_headers, "Horario posterior")
    changed_id = _user_id(changed_email)
    future_id = _user_id(future_email)

    with Session(bind=engine) as db:
        db.add(
            MedicationExpirySetting(
                warehouse_id=changed["id"],
                day_of_month=1,
                hour_of_day=4,
                updated_by=changed_id,
            )
        )
        db.add(
            MedicationExpirySetting(
                warehouse_id=future["id"],
                day_of_month=10,
                hour_of_day=2,
                updated_by=future_id,
            )
        )
        db.commit()

    monkeypatch.setattr(notifications, "send_smtp_message", lambda *_args, **_kwargs: None)
    with Session(bind=engine) as db:
        before_changed_time = notifications.process_due_warehouses(
            db,
            now=datetime(2026, 1, 1, 3, 45, tzinfo=ZoneInfo("Europe/Madrid")),
        )
        at_changed_time = notifications.process_due_warehouses(
            db,
            now=datetime(2026, 1, 1, 4, 0, tzinfo=ZoneInfo("Europe/Madrid")),
        )

    assert before_changed_time.processed_warehouses == 1
    assert before_changed_time.empty_warehouses == 1
    assert at_changed_time.processed_warehouses == 2
    assert at_changed_time.empty_warehouses == 2


def test_first_run_after_spring_dst_gap_is_due(client, monkeypatch):
    email = "expiry-schedule-dst@example.com"
    headers = signup_and_login(client, email)
    warehouse = create_warehouse(client, headers, "Horario de verano")
    user_id = _user_id(email)
    with Session(bind=engine) as db:
        _add_smtp(db, warehouse["id"], user_id)
        _add_medication(
            db,
            warehouse_id=warehouse["id"],
            created_by=user_id,
            name="Medicamento",
            shelf_name="Estante",
            expiries=[(3, 2023), (10, 2026)],
        )
        db.add(
            MedicationExpirySetting(
                warehouse_id=warehouse["id"],
                day_of_month=26,
                hour_of_day=2,
                updated_by=user_id,
            )
        )
        db.commit()

    calls: list[str] = []
    monkeypatch.setattr(
        notifications,
        "send_smtp_message",
        lambda _smtp, *, to_email, subject, body: calls.append(to_email),
    )
    with Session(bind=engine) as db:
        after_spring_gap = notifications.process_due_warehouses(
            db,
            now=datetime(2023, 3, 26, 3, 0, tzinfo=ZoneInfo("Europe/Madrid")),
        )
        repeated_tick = notifications.process_due_warehouses(
            db,
            now=datetime(2023, 3, 26, 3, 15, tzinfo=ZoneInfo("Europe/Madrid")),
        )

    assert after_spring_gap.delivered == 1
    assert repeated_tick.skipped == 1
    assert calls == [email]


def test_repeated_fall_hour_does_not_duplicate_monthly_delivery(client, monkeypatch):
    email = "expiry-schedule-fall@example.com"
    headers = signup_and_login(client, email)
    warehouse = create_warehouse(client, headers, "Hora repetida")
    user_id = _user_id(email)
    with Session(bind=engine) as db:
        _add_smtp(db, warehouse["id"], user_id)
        _add_medication(
            db,
            warehouse_id=warehouse["id"],
            created_by=user_id,
            name="Medicamento",
            shelf_name="Estante",
            expiries=[(10, 2026)],
        )
        db.add(
            MedicationExpirySetting(
                warehouse_id=warehouse["id"],
                day_of_month=25,
                hour_of_day=2,
                updated_by=user_id,
            )
        )
        db.commit()

    calls: list[str] = []
    monkeypatch.setattr(
        notifications,
        "send_smtp_message",
        lambda _smtp, *, to_email, subject, body: calls.append(to_email),
    )
    local_zone = ZoneInfo("Europe/Madrid")
    first_0200 = datetime(2026, 10, 25, 2, 15, tzinfo=local_zone, fold=0)
    second_0200 = datetime(2026, 10, 25, 2, 15, tzinfo=local_zone, fold=1)
    assert first_0200.utcoffset() != second_0200.utcoffset()
    with Session(bind=engine) as db:
        first = notifications.process_due_warehouses(db, now=first_0200)
        second = notifications.process_due_warehouses(db, now=second_0200)

    assert first.delivered == 1
    assert second.skipped == 1
    assert calls == [email]
