from datetime import datetime

from sqlalchemy import (
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    UniqueConstraint,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class MedicationBox(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "medication_boxes"
    __table_args__ = (
        CheckConstraint("expiry_month BETWEEN 1 AND 12", name="ck_medication_boxes_expiry_month"),
        CheckConstraint("expiry_year BETWEEN 1 AND 9999", name="ck_medication_boxes_expiry_year"),
        CheckConstraint(
            "content_level IN ('mucho', 'poco')", name="ck_medication_boxes_content_level"
        ),
        UniqueConstraint("item_id", "create_command_id", name="uq_medication_boxes_item_command"),
        Index(
            "ix_medication_boxes_item_available_expiry",
            "item_id",
            "removed_at",
            "expiry_year",
            "expiry_month",
        ),
    )

    warehouse_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("warehouses.id"), nullable=False, index=True
    )
    item_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("items.id"), nullable=False, index=True
    )
    expiry_month: Mapped[int] = mapped_column(Integer, nullable=False)
    expiry_year: Mapped[int] = mapped_column(Integer, nullable=False)
    content_level: Mapped[str] = mapped_column(String(8), nullable=False)
    create_command_id: Mapped[str] = mapped_column(String(64), nullable=False)
    version: Mapped[int] = mapped_column(Integer, default=1, server_default="1", nullable=False)
    created_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)
    updated_by: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )
    removed_at: Mapped[datetime | None] = mapped_column(
        DateTime(timezone=True), nullable=True, index=True
    )
    removed_by: Mapped[str | None] = mapped_column(
        String(36), ForeignKey("users.id"), nullable=True
    )

    warehouse = relationship("Warehouse", back_populates="medication_boxes")
    item = relationship("Item", back_populates="medication_boxes")
