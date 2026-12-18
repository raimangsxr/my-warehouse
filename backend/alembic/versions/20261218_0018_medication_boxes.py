"""add medication boxes and expiry notification models

Revision ID: 20261218_0018
Revises: 20261216_0017
Create Date: 2026-12-18 00:00:00
"""

import sqlalchemy as sa

from alembic import op

revision = "20261218_0018"
down_revision = "20261216_0017"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column(
        "boxes",
        sa.Column("kind", sa.String(length=16), server_default=sa.text("'normal'"), nullable=False),
    )
    op.create_check_constraint("ck_boxes_kind", "boxes", "kind IN ('normal', 'medication')")

    op.create_table(
        "medication_boxes",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("warehouse_id", sa.String(length=36), nullable=False),
        sa.Column("item_id", sa.String(length=36), nullable=False),
        sa.Column("expiry_month", sa.Integer(), nullable=False),
        sa.Column("expiry_year", sa.Integer(), nullable=False),
        sa.Column("content_level", sa.String(length=8), nullable=False),
        sa.Column("create_command_id", sa.String(length=64), nullable=False),
        sa.Column("version", sa.Integer(), server_default="1", nullable=False),
        sa.Column("created_by", sa.String(length=36), nullable=False),
        sa.Column("updated_by", sa.String(length=36), nullable=True),
        sa.Column("removed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("removed_by", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("expiry_month BETWEEN 1 AND 12", name="ck_medication_boxes_expiry_month"),
        sa.CheckConstraint("expiry_year BETWEEN 1 AND 9999", name="ck_medication_boxes_expiry_year"),
        sa.CheckConstraint("content_level IN ('mucho', 'poco')", name="ck_medication_boxes_content_level"),
        sa.ForeignKeyConstraint(["warehouse_id"], ["warehouses.id"]),
        sa.ForeignKeyConstraint(["item_id"], ["items.id"]),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"]),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"]),
        sa.ForeignKeyConstraint(["removed_by"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("item_id", "create_command_id", name="uq_medication_boxes_item_command"),
    )
    op.create_index("ix_medication_boxes_warehouse_id", "medication_boxes", ["warehouse_id"])
    op.create_index("ix_medication_boxes_item_id", "medication_boxes", ["item_id"])
    op.create_index("ix_medication_boxes_removed_at", "medication_boxes", ["removed_at"])
    op.create_index(
        "ix_medication_boxes_item_available_expiry",
        "medication_boxes",
        ["item_id", "removed_at", "expiry_year", "expiry_month"],
    )

    op.create_table(
        "medication_expiry_settings",
        sa.Column("warehouse_id", sa.String(length=36), nullable=False),
        sa.Column("day_of_month", sa.Integer(), server_default="1", nullable=False),
        sa.Column("hour_of_day", sa.Integer(), server_default="2", nullable=False),
        sa.Column("updated_by", sa.String(length=36), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint("day_of_month BETWEEN 1 AND 28", name="ck_medication_expiry_day"),
        sa.CheckConstraint("hour_of_day BETWEEN 0 AND 23", name="ck_medication_expiry_hour"),
        sa.ForeignKeyConstraint(["warehouse_id"], ["warehouses.id"]),
        sa.ForeignKeyConstraint(["updated_by"], ["users.id"]),
        sa.PrimaryKeyConstraint("warehouse_id"),
    )
    op.create_index(
        "ix_medication_expiry_settings_updated_by", "medication_expiry_settings", ["updated_by"]
    )

    op.create_table(
        "medication_expiry_deliveries",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("warehouse_id", sa.String(length=36), nullable=False),
        sa.Column("recipient_user_id", sa.String(length=36), nullable=False),
        sa.Column("period", sa.String(length=7), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("attempt_count", sa.Integer(), nullable=False),
        sa.Column("delivered_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("last_error", sa.String(length=500), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "status IN ('pending', 'delivered', 'failed')", name="ck_medication_expiry_delivery_status"
        ),
        sa.CheckConstraint("attempt_count >= 0", name="ck_medication_expiry_delivery_attempts"),
        sa.ForeignKeyConstraint(["warehouse_id"], ["warehouses.id"]),
        sa.ForeignKeyConstraint(["recipient_user_id"], ["users.id"]),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "warehouse_id",
            "recipient_user_id",
            "period",
            name="uq_medication_expiry_delivery_recipient_period",
        ),
    )
    op.create_index(
        "ix_medication_expiry_deliveries_warehouse_id", "medication_expiry_deliveries", ["warehouse_id"]
    )
    op.create_index(
        "ix_medication_expiry_deliveries_recipient_user_id",
        "medication_expiry_deliveries",
        ["recipient_user_id"],
    )
    op.create_index("ix_medication_expiry_deliveries_period", "medication_expiry_deliveries", ["period"])


def downgrade() -> None:
    op.drop_index("ix_medication_expiry_deliveries_period", table_name="medication_expiry_deliveries")
    op.drop_index(
        "ix_medication_expiry_deliveries_recipient_user_id", table_name="medication_expiry_deliveries"
    )
    op.drop_index("ix_medication_expiry_deliveries_warehouse_id", table_name="medication_expiry_deliveries")
    op.drop_table("medication_expiry_deliveries")

    op.drop_index("ix_medication_expiry_settings_updated_by", table_name="medication_expiry_settings")
    op.drop_table("medication_expiry_settings")

    op.drop_index("ix_medication_boxes_item_available_expiry", table_name="medication_boxes")
    op.drop_index("ix_medication_boxes_removed_at", table_name="medication_boxes")
    op.drop_index("ix_medication_boxes_item_id", table_name="medication_boxes")
    op.drop_index("ix_medication_boxes_warehouse_id", table_name="medication_boxes")
    op.drop_table("medication_boxes")

    op.drop_constraint("ck_boxes_kind", "boxes", type_="check")
    op.drop_column("boxes", "kind")
