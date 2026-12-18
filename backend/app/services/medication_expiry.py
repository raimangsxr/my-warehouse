from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.medication_box import MedicationBox


def next_expiry_by_item(db: Session, item_ids: list[str]) -> dict[str, str]:
    if not item_ids:
        return {}
    month_index = MedicationBox.expiry_year * 12 + MedicationBox.expiry_month - 1
    rows = db.execute(
        select(MedicationBox.item_id, func.min(month_index))
        .where(
            MedicationBox.item_id.in_(item_ids),
            MedicationBox.removed_at.is_(None),
        )
        .group_by(MedicationBox.item_id)
    ).all()
    return {
        item_id: f"{(month_index % 12) + 1:02d}/{month_index // 12:04d}"
        for item_id, month_index in rows
    }
