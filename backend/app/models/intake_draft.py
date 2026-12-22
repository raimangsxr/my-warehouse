from sqlalchemy import JSON, Boolean, CheckConstraint, Float, ForeignKey, Index, Integer, String
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class IntakeDraft(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "intake_drafts"

    warehouse_id: Mapped[str] = mapped_column(String(36), ForeignKey("warehouses.id"), index=True)
    batch_id: Mapped[str] = mapped_column(String(36), ForeignKey("intake_batches.id"), index=True)
    photo_url: Mapped[str] = mapped_column(String(500), nullable=False)
    status: Mapped[str] = mapped_column(String(24), default="uploaded", nullable=False, index=True)
    position: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    suggested_name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    name: Mapped[str | None] = mapped_column(String(160), nullable=True)
    description: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    highlight_note: Mapped[str | None] = mapped_column(String(40), nullable=True)
    tags: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    aliases: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    confidence: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    warnings: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    llm_used: Mapped[bool] = mapped_column(Boolean, default=False, nullable=False)
    error_message: Mapped[str | None] = mapped_column(String(500), nullable=True)
    processing_attempts: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    quantity: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    committed_quantity: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    created_item_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("items.id"), nullable=True, index=True)

    batch = relationship("IntakeBatch", back_populates="drafts")
    created_item = relationship("Item")
    medication_boxes = relationship(
        "IntakeDraftMedicationBox",
        back_populates="draft",
        cascade="all, delete-orphan",
        order_by="IntakeDraftMedicationBox.position",
        passive_deletes=True,
    )


class IntakeDraftMedicationBox(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "intake_draft_medication_boxes"

    __table_args__ = (
        CheckConstraint(
            "expiry_month IS NULL OR expiry_month BETWEEN 1 AND 12",
            name="ck_intake_draft_medication_boxes_expiry_month",
        ),
        CheckConstraint(
            "expiry_year IS NULL OR expiry_year BETWEEN 1 AND 9999",
            name="ck_intake_draft_medication_boxes_expiry_year",
        ),
        CheckConstraint(
            "content_level IS NULL OR content_level IN ('mucho', 'poco')",
            name="ck_intake_draft_medication_boxes_content",
        ),
        Index(
            "ix_intake_draft_medication_boxes_draft_position",
            "draft_id",
            "position",
        ),
    )

    warehouse_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("warehouses.id"), nullable=False, index=True
    )
    draft_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("intake_drafts.id", ondelete="CASCADE"), nullable=False, index=True
    )
    position: Mapped[int] = mapped_column(Integer, nullable=False)
    expiry_month: Mapped[int | None] = mapped_column(Integer, nullable=True)
    expiry_year: Mapped[int | None] = mapped_column(Integer, nullable=True)
    content_level: Mapped[str | None] = mapped_column(String(8), nullable=True)

    draft = relationship("IntakeDraft", back_populates="medication_boxes")
