from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, PrimaryKeyConstraint, String, func
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class ItemTombstone(Base):
    """Durable warehouse-scoped marker preventing a purged item ID from returning via sync."""

    __tablename__ = "item_tombstones"
    __table_args__ = (PrimaryKeyConstraint("warehouse_id", "item_id", name="pk_item_tombstones"),)

    warehouse_id: Mapped[str] = mapped_column(
        String(36),
        ForeignKey("warehouses.id", ondelete="CASCADE"),
        nullable=False,
    )
    item_id: Mapped[str] = mapped_column(String(36), nullable=False)
    purged_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), server_default=func.now(), nullable=False)
