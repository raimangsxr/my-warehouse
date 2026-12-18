import logging
from dataclasses import dataclass
from datetime import UTC, datetime
from zoneinfo import ZoneInfo

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.box import Box
from app.models.item import Item
from app.models.medication_box import MedicationBox
from app.models.medication_expiry_delivery import MedicationExpiryDelivery
from app.models.medication_expiry_setting import MedicationExpirySetting
from app.models.membership import Membership
from app.models.smtp_setting import SMTPSetting
from app.models.user import User
from app.models.warehouse import Warehouse
from app.services.smtp_mailer import SMTPConfigurationError, SMTPDeliveryError, send_smtp_message

logger = logging.getLogger(__name__)
APPLICATION_TIMEZONE = ZoneInfo("Europe/Madrid")
SMTP_FAILURE_CATEGORIES = {
    "authentication": "smtp:authentication",
    "connection": "smtp:connection",
    "timeout": "smtp:timeout",
    "delivery": "smtp:delivery",
}


@dataclass(frozen=True)
class MedicationExpiryRunSummary:
    processed_warehouses: int = 0
    attempted: int = 0
    delivered: int = 0
    failed: int = 0
    skipped: int = 0
    empty_warehouses: int = 0


@dataclass(frozen=True)
class MedicationExpiryEntry:
    item_id: str
    item_name: str
    box_path: str
    box_number: int
    expiry_month: int
    expiry_year: int
    classification: str


def _as_local_time(value: datetime | None) -> datetime:
    if value is None:
        return datetime.now(APPLICATION_TIMEZONE)
    if value.tzinfo is None:
        return value.replace(tzinfo=APPLICATION_TIMEZONE)
    return value.astimezone(APPLICATION_TIMEZONE)


def classify_expiry_month(
    expiry_month: int,
    expiry_year: int,
    current_month: int,
    current_year: int,
) -> str | None:
    """Classify a month/year expiry; the month remains valid through its last day."""
    month_delta = (expiry_year - current_year) * 12 + expiry_month - current_month
    if month_delta == 1:
        return "Caduca el mes que viene"
    if month_delta == 0:
        return "Caduca este mes"
    if month_delta < 0:
        months_ago = -month_delta
        unit = "mes" if months_ago == 1 else "meses"
        return f"Caducó hace {months_ago} {unit}"
    return None


def _box_path(box: Box, boxes_by_id: dict[str, Box]) -> str | None:
    names: list[str] = []
    current: Box | None = box
    visited: set[str] = set()
    while current is not None:
        if current.id in visited or current.id not in boxes_by_id:
            return None
        visited.add(current.id)
        names.append(current.name)
        if current.parent_box_id is None:
            break
        current = boxes_by_id.get(current.parent_box_id)
        if current is None:
            return None
    return " > ".join(reversed(names))


def get_expiry_entries(
    db: Session,
    warehouse_id: str,
    *,
    current_month: int,
    current_year: int,
) -> list[MedicationExpiryEntry]:
    """Return current/next/past boxes whose item and full box path are active."""
    active_boxes = db.scalars(
        select(Box).where(Box.warehouse_id == warehouse_id, Box.deleted_at.is_(None))
    ).all()
    boxes_by_id = {box.id: box for box in active_boxes}
    records = db.execute(
        select(MedicationBox, Item, Box)
        .join(Item, Item.id == MedicationBox.item_id)
        .join(Box, Box.id == Item.box_id)
        .where(
            MedicationBox.warehouse_id == warehouse_id,
            MedicationBox.removed_at.is_(None),
            Item.warehouse_id == warehouse_id,
            Item.deleted_at.is_(None),
            Box.warehouse_id == warehouse_id,
            Box.kind == "medication",
            Box.deleted_at.is_(None),
        )
    ).all()

    by_item: dict[str, list[tuple[MedicationBox, Item, Box, str]]] = {}
    for physical_box, item, box in records:
        path = _box_path(box, boxes_by_id)
        if path is not None:
            by_item.setdefault(item.id, []).append((physical_box, item, box, path))

    entries: list[MedicationExpiryEntry] = []
    for rows in by_item.values():
        rows.sort(
            key=lambda row: (
                row[0].expiry_year,
                row[0].expiry_month,
                row[0].created_at,
                row[0].id,
            )
        )
        for box_number, (physical_box, item, _box, path) in enumerate(rows, start=1):
            classification = classify_expiry_month(
                physical_box.expiry_month,
                physical_box.expiry_year,
                current_month,
                current_year,
            )
            if classification is None:
                continue
            entries.append(
                MedicationExpiryEntry(
                    item_id=item.id,
                    item_name=item.name,
                    box_path=path,
                    box_number=box_number,
                    expiry_month=physical_box.expiry_month,
                    expiry_year=physical_box.expiry_year,
                    classification=classification,
                )
            )

    return sorted(
        entries,
        key=lambda entry: (
            entry.item_name.casefold(),
            entry.box_path.casefold(),
            entry.expiry_year,
            entry.expiry_month,
            entry.box_number,
            entry.item_id,
        ),
    )


def _render_summary(warehouse_name: str, period: str, entries: list[MedicationExpiryEntry]) -> str:
    lines = [
        f"Resumen de caducidades de medicamentos · {period}",
        f"Almacén: {warehouse_name}",
        "",
    ]
    for entry in entries:
        lines.append(
            f"{entry.item_name} — {entry.box_path} — Caja {entry.box_number} — "
            f"{entry.expiry_month:02d}/{entry.expiry_year:04d} — {entry.classification}"
        )
    return "\n".join(lines)


def _warehouse_is_due(
    local_now: datetime, setting: MedicationExpirySetting | None
) -> bool:
    day = setting.day_of_month if setting else 1
    hour = setting.hour_of_day if setting else 2
    return (local_now.day, local_now.hour) >= (day, hour)


def process_due_warehouses(
    db: Session, *, now: datetime | None = None
) -> MedicationExpiryRunSummary:
    """Send each due warehouse's monthly summary to its current members.

    This function owns its transaction boundaries. A warehouse row is locked while member
    deliveries are checked and sent so concurrent CronJob invocations cannot send the same
    warehouse/recipient/period simultaneously.
    """
    local_now = _as_local_time(now)
    candidates = db.execute(
        select(Warehouse.id, MedicationExpirySetting.day_of_month, MedicationExpirySetting.hour_of_day)
        .outerjoin(
            MedicationExpirySetting,
            MedicationExpirySetting.warehouse_id == Warehouse.id,
        )
        .order_by(Warehouse.id)
    ).all()
    due_ids = [
        warehouse_id
        for warehouse_id, day, hour in candidates
        if (local_now.day, local_now.hour) >= (day or 1, hour if hour is not None else 2)
    ]
    db.rollback()

    processed = attempted = delivered = failed = skipped = empty = 0
    for warehouse_id in due_ids:
        try:
            warehouse = db.scalar(
                select(Warehouse).where(Warehouse.id == warehouse_id).with_for_update()
            )
            if warehouse is None:
                db.rollback()
                continue

            setting = db.get(MedicationExpirySetting, warehouse_id)
            if not _warehouse_is_due(local_now, setting):
                db.rollback()
                continue
            max_attempts = setting.max_attempts if setting else 3

            processed += 1
            period = f"{local_now.year:04d}-{local_now.month:02d}"
            entries = get_expiry_entries(
                db,
                warehouse_id,
                current_month=local_now.month,
                current_year=local_now.year,
            )
            if not entries:
                empty += 1
                db.commit()
                continue

            body = _render_summary(warehouse.name, period, entries)
            subject = f"Avisos de caducidad de medicamentos · {period}"
            member_ids = db.scalars(
                select(Membership.user_id)
                .where(Membership.warehouse_id == warehouse_id)
                .order_by(Membership.user_id)
            ).all()
            smtp_setting = db.get(SMTPSetting, warehouse_id)

            for user_id in member_ids:
                membership = db.scalar(
                    select(Membership)
                    .where(
                        Membership.warehouse_id == warehouse_id,
                        Membership.user_id == user_id,
                    )
                    .with_for_update()
                )
                if membership is None:
                    skipped += 1
                    continue
                recipient = db.get(User, user_id)
                if recipient is None or not recipient.email.strip():
                    skipped += 1
                    continue

                delivery = db.scalar(
                    select(MedicationExpiryDelivery)
                    .where(
                        MedicationExpiryDelivery.warehouse_id == warehouse_id,
                        MedicationExpiryDelivery.recipient_user_id == user_id,
                        MedicationExpiryDelivery.period == period,
                    )
                    .with_for_update()
                )
                if delivery is not None and delivery.status == "delivered":
                    skipped += 1
                    continue
                if delivery is not None and delivery.attempt_count >= max_attempts:
                    skipped += 1
                    continue
                if delivery is None:
                    delivery = MedicationExpiryDelivery(
                        warehouse_id=warehouse_id,
                        recipient_user_id=user_id,
                        period=period,
                        status="pending",
                    )
                    db.add(delivery)
                    db.flush()

                delivery.attempt_count += 1
                delivery.last_error = None
                attempted += 1
                try:
                    if smtp_setting is None:
                        raise SMTPConfigurationError("SMTP is not configured")
                    send_smtp_message(
                        smtp_setting,
                        to_email=recipient.email,
                        subject=subject,
                        body=body,
                    )
                except SMTPConfigurationError:
                    delivery.status = "failed"
                    delivery.last_error = "smtp:configuration"
                    failed += 1
                    logger.warning(
                        "Medication expiry email failed warehouse_id=%s recipient_user_id=%s failure=smtp:configuration",
                        warehouse_id,
                        user_id,
                    )
                except SMTPDeliveryError as exc:
                    delivery.status = "failed"
                    delivery.last_error = SMTP_FAILURE_CATEGORIES.get(exc.code, "smtp:delivery")
                    failed += 1
                    logger.warning(
                        "Medication expiry email failed warehouse_id=%s recipient_user_id=%s failure=%s",
                        warehouse_id,
                        user_id,
                        delivery.last_error,
                    )
                except Exception:  # noqa: BLE001
                    delivery.status = "failed"
                    delivery.last_error = "smtp:unexpected"
                    failed += 1
                    logger.error(
                        "Medication expiry email failed warehouse_id=%s recipient_user_id=%s failure=smtp:unexpected",
                        warehouse_id,
                        user_id,
                    )
                else:
                    delivery.status = "delivered"
                    delivery.delivered_at = datetime.now(UTC)
                    delivered += 1

            db.commit()
        except Exception:
            db.rollback()
            raise

    return MedicationExpiryRunSummary(
        processed_warehouses=processed,
        attempted=attempted,
        delivered=delivered,
        failed=failed,
        skipped=skipped,
        empty_warehouses=empty,
    )
