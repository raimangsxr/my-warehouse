from datetime import datetime

from sqlalchemy import DateTime, ForeignKey, Index, PrimaryKeyConstraint, String
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base


class PrivateMediaUpload(Base):
    """Short-lived owner grant for a newly uploaded photo before an item references it."""

    __tablename__ = "private_media_uploads"
    __table_args__ = (
        PrimaryKeyConstraint("warehouse_id", "relative_path", name="pk_private_media_uploads"),
        Index("ix_private_media_uploads_expires_at", "expires_at"),
    )

    warehouse_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), nullable=False
    )
    relative_path: Mapped[str] = mapped_column(String(512), nullable=False)
    uploaded_by: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    expires_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False)
