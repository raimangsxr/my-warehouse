"""PostgreSQL locking checks for concurrent monthly medication notification runs."""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime
from threading import Event
from time import monotonic, sleep
from uuid import uuid4
from zoneinfo import ZoneInfo

from sqlalchemy import select, text
from sqlalchemy.orm import Session
from test_sync_commit_order_postgres import create_pull_identity

from app.models.box import Box
from app.models.item import Item
from app.models.medication_box import MedicationBox
from app.models.medication_expiry_delivery import MedicationExpiryDelivery
from app.models.smtp_setting import SMTPSetting
from app.services import medication_expiry_notifications as notifications

pytest_plugins = ("test_sync_commit_order_postgres",)


def test_postgres_serializes_concurrent_recipient_delivery(postgres_app_db, monkeypatch):
    engine = postgres_app_db
    user_id, warehouse_id = create_pull_identity(engine)
    box_id, item_id = str(uuid4()), str(uuid4())
    with Session(engine) as db:
        db.add(
            Box(
                id=box_id,
                warehouse_id=warehouse_id,
                name="Botiquín",
                kind="medication",
                qr_token=str(uuid4()),
                short_code=f"M{uuid4().hex[:5].upper()}",
            )
        )
        db.add(Item(id=item_id, warehouse_id=warehouse_id, box_id=box_id, name="Analgésico"))
        db.flush()
        db.add(
            MedicationBox(
                warehouse_id=warehouse_id,
                item_id=item_id,
                expiry_month=1,
                expiry_year=2026,
                content_level="mucho",
                create_command_id=f"seed:{uuid4()}",
                created_by=user_id,
            )
        )
        db.add(
            SMTPSetting(
                warehouse_id=warehouse_id,
                host="mail.example.test",
                port=587,
                encryption_mode="starttls",
                from_address="warehouse@example.test",
                updated_by=user_id,
            )
        )
        db.commit()

    first_send_started = Event()
    release_first_send = Event()
    second_backend_pid: list[int] = []
    second_started = Event()
    calls: list[str] = []

    def blocked_send(_smtp, *, to_email: str, subject: str, body: str) -> None:
        calls.append(to_email)
        first_send_started.set()
        if not release_first_send.wait(timeout=10):
            raise TimeoutError("test release was not signalled")

    monkeypatch.setattr(notifications, "send_smtp_message", blocked_send)
    now = datetime(2026, 1, 1, 2, 0, tzinfo=ZoneInfo("Europe/Madrid"))

    def run_once(*, is_second: bool = False):
        with Session(engine) as db:
            if is_second:
                second_backend_pid.append(db.scalar(text("SELECT pg_backend_pid()")))
                second_started.set()
            return notifications.process_due_warehouses(db, now=now)

    with ThreadPoolExecutor(max_workers=2) as pool:
        first = pool.submit(run_once)
        assert first_send_started.wait(timeout=10)
        second = pool.submit(run_once, is_second=True)
        assert second_started.wait(timeout=10)

        deadline = monotonic() + 5
        blocked_on_lock = False
        while monotonic() < deadline:
            with engine.connect() as observer:
                wait_event = observer.scalar(
                    text("SELECT wait_event_type FROM pg_stat_activity WHERE pid = :pid"),
                    {"pid": second_backend_pid[0]},
                )
            if wait_event == "Lock":
                blocked_on_lock = True
                break
            sleep(0.01)

        release_first_send.set()
        first_result = first.result(timeout=10)
        second_result = second.result(timeout=10)

    assert blocked_on_lock
    assert first_result.delivered == 1
    assert second_result.skipped == 1
    assert calls == [f"pull-{user_id}@example.com"]
    with Session(engine) as db:
        delivery = db.scalar(select(MedicationExpiryDelivery))
        assert delivery is not None
        assert (delivery.status, delivery.attempt_count) == ("delivered", 1)
