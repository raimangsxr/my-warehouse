from datetime import datetime

from sqlalchemy import (
    JSON,
    CheckConstraint,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    PrimaryKeyConstraint,
    String,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import Mapped, mapped_column

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class BoxTransfer(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "box_transfers"
    __table_args__ = (
        CheckConstraint(
            "status IN ('queued', 'preparing', 'committing', 'completed', 'failed')",
            name="ck_box_transfers_status",
        ),
        CheckConstraint("total_boxes >= 0 AND prepared_boxes BETWEEN 0 AND total_boxes", name="ck_box_transfers_box_progress"),
        CheckConstraint("total_items >= 0 AND prepared_items BETWEEN 0 AND total_items", name="ck_box_transfers_item_progress"),
        CheckConstraint("total_photos >= 0 AND prepared_photos BETWEEN 0 AND total_photos", name="ck_box_transfers_photo_progress"),
        UniqueConstraint(
            "origin_warehouse_id",
            "requested_by_user_id",
            "idempotency_key_hash",
            name="uq_box_transfers_idempotency",
        ),
        Index("ix_box_transfers_origin_status", "origin_warehouse_id", "status"),
        Index("ix_box_transfers_destination_status", "destination_warehouse_id", "status"),
        Index("ix_box_transfers_origin_root_status", "origin_warehouse_id", "root_box_id", "status"),
    )

    origin_warehouse_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), nullable=False
    )
    destination_warehouse_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), nullable=False
    )
    root_box_id: Mapped[str] = mapped_column(String(36), nullable=False)
    root_box_name: Mapped[str] = mapped_column(String(120), default="", server_default="", nullable=False)
    requested_by_user_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("users.id", ondelete="RESTRICT"), nullable=False
    )
    idempotency_key_hash: Mapped[str] = mapped_column(String(64), nullable=False)
    review_fingerprint: Mapped[str] = mapped_column(String(64), nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="queued", server_default="queued", nullable=False)
    total_boxes: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    prepared_boxes: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    total_items: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    prepared_items: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    total_photos: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    prepared_photos: Mapped[int] = mapped_column(Integer, default=0, server_default="0", nullable=False)
    error_message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    started_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    media_manifest_json: Mapped[dict] = mapped_column(JSON, default=dict, server_default="{}", nullable=False)
    media_cleanup_completed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class TransferredEntityMarker(Base):
    """Origin-only identity marker used to reject commands queued before a transfer."""

    __tablename__ = "transferred_entity_markers"
    __table_args__ = (
        CheckConstraint("entity_type IN ('box', 'item')", name="ck_transferred_entity_markers_type"),
        PrimaryKeyConstraint(
            "warehouse_id", "entity_type", "entity_id", name="pk_transferred_entity_markers"
        ),
        Index("ix_transferred_entity_markers_entity", "entity_type", "entity_id"),
    )

    warehouse_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), nullable=False
    )
    entity_type: Mapped[str] = mapped_column(String(8), nullable=False)
    entity_id: Mapped[str] = mapped_column(String(36), nullable=False)
    entity_name: Mapped[str] = mapped_column(String(160), nullable=False)
    transferred_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
