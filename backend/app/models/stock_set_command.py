from sqlalchemy import CheckConstraint, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class StockSetCommand(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    """Persistent idempotency record for an absolute stock set request."""

    __tablename__ = "stock_set_commands"
    __table_args__ = (
        UniqueConstraint("item_id", "command_id", name="uq_stock_set_commands_item_command"),
        CheckConstraint("expected_stock BETWEEN 0 AND 9999", name="ck_stock_set_expected_range"),
        CheckConstraint("target_stock BETWEEN 0 AND 9999", name="ck_stock_set_target_range"),
    )

    warehouse_id: Mapped[str] = mapped_column(String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), index=True)
    item_id: Mapped[str] = mapped_column(String(36), ForeignKey("items.id", ondelete="CASCADE"), index=True)
    command_id: Mapped[str] = mapped_column(String(64), nullable=False)
    expected_stock: Mapped[int] = mapped_column(Integer, nullable=False)
    target_stock: Mapped[int] = mapped_column(Integer, nullable=False)

    item = relationship("Item", back_populates="stock_set_commands")
