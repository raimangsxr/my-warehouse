from sqlalchemy import (
    JSON,
    CheckConstraint,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin


class ReorganizationPlan(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "reorganization_plans"
    __table_args__ = (
        CheckConstraint(
            "status IN ('active', 'completed', 'cancelled')",
            name="ck_reorganization_plans_status",
        ),
        UniqueConstraint(
            "warehouse_id", "request_id", name="uq_reorganization_plans_warehouse_request"
        ),
        Index(
            "uq_reorganization_plans_active_warehouse",
            "warehouse_id",
            unique=True,
            sqlite_where=text("status = 'active'"),
            postgresql_where=text("status = 'active'"),
        ),
    )

    warehouse_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("warehouses.id", ondelete="CASCADE"), nullable=False, index=True
    )
    request_id: Mapped[str] = mapped_column(String(64), nullable=False)
    source_box_id: Mapped[str] = mapped_column(String(36), nullable=False)
    destination_box_id: Mapped[str] = mapped_column(String(36), nullable=False)
    created_by: Mapped[str] = mapped_column(String(36), ForeignKey("users.id"), nullable=False)
    closed_by: Mapped[str | None] = mapped_column(String(36), ForeignKey("users.id"), nullable=True)
    status: Mapped[str] = mapped_column(String(16), default="active", nullable=False, index=True)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    confirmation_results: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)
    undo_results: Mapped[dict] = mapped_column(JSON, default=dict, nullable=False)

    steps = relationship(
        "ReorganizationStep",
        back_populates="plan",
        cascade="all, delete-orphan",
        passive_deletes=True,
        order_by="ReorganizationStep.id",
    )


class ReorganizationStep(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "reorganization_steps"
    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'done', 'skipped', 'excluded', 'conflict', 'resolved')",
            name="ck_reorganization_steps_status",
        ),
        UniqueConstraint("plan_id", "item_id", name="uq_reorganization_steps_plan_item"),
        Index("ix_reorganization_steps_plan_status", "plan_id", "status"),
    )

    plan_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("reorganization_plans.id", ondelete="CASCADE"), nullable=False
    )
    # Keep the item identifier after a permanent purge so the plan can report a conflict.
    item_id: Mapped[str] = mapped_column(String(36), nullable=False, index=True)
    source_box_id: Mapped[str] = mapped_column(String(36), nullable=False)
    destination_box_id: Mapped[str] = mapped_column(String(36), nullable=False)
    item_version: Mapped[int] = mapped_column(Integer, nullable=False)
    status: Mapped[str] = mapped_column(String(16), default="pending", nullable=False, index=True)
    confirmation_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    group_seq: Mapped[int | None] = mapped_column(Integer, nullable=True)
    undo_id: Mapped[str | None] = mapped_column(String(64), nullable=True, index=True)
    conflict_reason: Mapped[str | None] = mapped_column(Text, nullable=True)

    plan = relationship("ReorganizationPlan", back_populates="steps")
