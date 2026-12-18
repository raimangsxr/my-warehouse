"""persist physical medication-box proposals on intake drafts

Revision ID: 20261218_0019
Revises: 20261218_0018
Create Date: 2026-12-18 00:00:00
"""

import sqlalchemy as sa

from alembic import op

revision = "20261218_0019"
down_revision = "20261218_0018"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "intake_draft_medication_boxes",
        sa.Column("warehouse_id", sa.String(length=36), nullable=False),
        sa.Column("draft_id", sa.String(length=36), nullable=False),
        sa.Column("position", sa.Integer(), nullable=False),
        sa.Column("expiry_month", sa.Integer(), nullable=True),
        sa.Column("expiry_year", sa.Integer(), nullable=True),
        sa.Column("content_level", sa.String(length=8), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.CheckConstraint(
            "expiry_month IS NULL OR expiry_month BETWEEN 1 AND 12",
            name="ck_intake_draft_medication_boxes_expiry_month",
        ),
        sa.CheckConstraint(
            "expiry_year IS NULL OR expiry_year BETWEEN 1 AND 9999",
            name="ck_intake_draft_medication_boxes_expiry_year",
        ),
        sa.CheckConstraint(
            "content_level IS NULL OR content_level IN ('mucho', 'poco')",
            name="ck_intake_draft_medication_boxes_content",
        ),
        sa.ForeignKeyConstraint(["draft_id"], ["intake_drafts.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["warehouse_id"], ["warehouses.id"]),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        "ix_intake_draft_medication_boxes_warehouse_id",
        "intake_draft_medication_boxes",
        ["warehouse_id"],
    )
    op.create_index(
        "ix_intake_draft_medication_boxes_draft_id",
        "intake_draft_medication_boxes",
        ["draft_id"],
    )
    op.create_index(
        "ix_intake_draft_medication_boxes_draft_position",
        "intake_draft_medication_boxes",
        ["draft_id", "position"],
    )


def downgrade() -> None:
    op.drop_index(
        "ix_intake_draft_medication_boxes_draft_position",
        table_name="intake_draft_medication_boxes",
    )
    op.drop_index(
        "ix_intake_draft_medication_boxes_draft_id",
        table_name="intake_draft_medication_boxes",
    )
    op.drop_index(
        "ix_intake_draft_medication_boxes_warehouse_id",
        table_name="intake_draft_medication_boxes",
    )
    op.drop_table("intake_draft_medication_boxes")
