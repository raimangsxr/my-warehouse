"""add guided box reorganization plans and steps

Revision ID: 20261219_0022
Revises: 20261219_0021
Create Date: 2026-12-19 12:00:00
"""

import sqlalchemy as sa

from alembic import op

revision = "20261219_0022"
down_revision = "20261219_0021"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "reorganization_plans",
        sa.Column("warehouse_id", sa.String(length=36), nullable=False),
        sa.Column("request_id", sa.String(length=64), nullable=False),
        sa.Column("source_box_id", sa.String(length=36), nullable=False),
        sa.Column("destination_box_id", sa.String(length=36), nullable=False),
        sa.Column("created_by", sa.String(length=36), nullable=False),
        sa.Column("closed_by", sa.String(length=36), nullable=True),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("version", sa.Integer(), nullable=False),
        sa.Column("confirmation_results", sa.JSON(), nullable=False),
        sa.Column("undo_results", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.CheckConstraint(
            "status IN ('active', 'completed', 'cancelled')",
            name="ck_reorganization_plans_status",
        ),
        sa.ForeignKeyConstraint(["closed_by"], ["users.id"]),
        sa.ForeignKeyConstraint(["created_by"], ["users.id"]),
        sa.ForeignKeyConstraint(["warehouse_id"], ["warehouses.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "warehouse_id", "request_id", name="uq_reorganization_plans_warehouse_request"
        ),
    )
    op.create_index(
        "ix_reorganization_plans_warehouse_id",
        "reorganization_plans",
        ["warehouse_id"],
        unique=False,
    )
    op.create_index(
        "ix_reorganization_plans_status",
        "reorganization_plans",
        ["status"],
        unique=False,
    )
    op.create_index(
        "uq_reorganization_plans_active_warehouse",
        "reorganization_plans",
        ["warehouse_id"],
        unique=True,
        sqlite_where=sa.text("status = 'active'"),
        postgresql_where=sa.text("status = 'active'"),
    )

    op.create_table(
        "reorganization_steps",
        sa.Column("plan_id", sa.String(length=36), nullable=False),
        sa.Column("item_id", sa.String(length=36), nullable=False),
        sa.Column("source_box_id", sa.String(length=36), nullable=False),
        sa.Column("destination_box_id", sa.String(length=36), nullable=False),
        sa.Column("item_version", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=16), nullable=False),
        sa.Column("confirmation_id", sa.String(length=64), nullable=True),
        sa.Column("group_seq", sa.Integer(), nullable=True),
        sa.Column("undo_id", sa.String(length=64), nullable=True),
        sa.Column("conflict_reason", sa.Text(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.CheckConstraint(
            "status IN ('pending', 'done', 'skipped', 'excluded', 'conflict', 'resolved')",
            name="ck_reorganization_steps_status",
        ),
        sa.ForeignKeyConstraint(["plan_id"], ["reorganization_plans.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("plan_id", "item_id", name="uq_reorganization_steps_plan_item"),
    )
    op.create_index("ix_reorganization_steps_plan_id", "reorganization_steps", ["plan_id"])
    op.create_index("ix_reorganization_steps_item_id", "reorganization_steps", ["item_id"])
    op.create_index("ix_reorganization_steps_status", "reorganization_steps", ["status"])
    op.create_index("ix_reorganization_steps_confirmation_id", "reorganization_steps", ["confirmation_id"])
    op.create_index("ix_reorganization_steps_undo_id", "reorganization_steps", ["undo_id"])
    op.create_index(
        "ix_reorganization_steps_plan_status", "reorganization_steps", ["plan_id", "status"]
    )


def downgrade() -> None:
    op.drop_table("reorganization_steps")
    op.drop_table("reorganization_plans")
