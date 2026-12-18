from datetime import datetime

from sqlalchemy import CheckConstraint, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class MedicationExpiryDelivery(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "medication_expiry_deliveries"
    __table_args__ = (
        UniqueConstraint(
            "warehouse_id",
            "recipient_user_id",
            "period",
            name="uq_medication_expiry_delivery_recipient_period",
        ),
        CheckConstraint(
            "status IN ('pending', 'delivered', 'failed')", name="ck_medication_expiry_delivery_status"
        ),
        CheckConstraint("attempt_count >= 0", name="ck_medication_expiry_delivery_attempts"),
    )

    warehouse_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("warehouses.id"), nullable=False, index=True
    )
    recipient_user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=False, index=True
    )
    period: Mapped[str] = mapped_column(String(7), nullable=False, index=True)
    status: Mapped[str] = mapped_column(String(16), default="pending", nullable=False)
    attempt_count: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    delivered_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    last_error: Mapped[str | None] = mapped_column(String(500), nullable=True)

    warehouse = relationship("Warehouse", back_populates="medication_expiry_deliveries")
