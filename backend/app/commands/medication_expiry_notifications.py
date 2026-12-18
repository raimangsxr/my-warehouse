import logging

from app.db.session import SessionLocal
from app.services.medication_expiry_notifications import process_due_warehouses

logger = logging.getLogger(__name__)


def main() -> int:
    try:
        with SessionLocal() as db:
            summary = process_due_warehouses(db)
    except Exception:
        logger.error("Medication expiry notification run failed")
        raise

    print(
        "Medication expiry notifications: "
        f"warehouses={summary.processed_warehouses} "
        f"attempted={summary.attempted} delivered={summary.delivered} "
        f"failed={summary.failed} skipped={summary.skipped} "
        f"empty={summary.empty_warehouses}"
    )
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
