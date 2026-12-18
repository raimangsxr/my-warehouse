from sqlalchemy import CheckConstraint, ForeignKey, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin


class MedicationExpirySetting(TimestampMixin, Base):
    __tablename__ = "medication_expiry_settings"
    __table_args__ = (
        CheckConstraint("day_of_month BETWEEN 1 AND 28", name="ck_medication_expiry_day"),
        CheckConstraint("hour_of_day BETWEEN 0 AND 23", name="ck_medication_expiry_hour"),
        CheckConstraint("max_attempts BETWEEN 1 AND 10", name="ck_medication_expiry_max_attempts"),
    )

    warehouse_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("warehouses.id"), primary_key=True
    )
    day_of_month: Mapped[int] = mapped_column(Integer, default=1, server_default="1", nullable=False)
    hour_of_day: Mapped[int] = mapped_column(Integer, default=2, server_default="2", nullable=False)
    max_attempts: Mapped[int] = mapped_column(Integer, default=3, server_default="3", nullable=False)
    updated_by: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True, index=True
    )

    warehouse = relationship("Warehouse", back_populates="medication_expiry_setting")
