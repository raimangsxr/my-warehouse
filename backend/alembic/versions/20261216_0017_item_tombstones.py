"""add warehouse-scoped tombstones for permanently purged items

Revision ID: 20261216_0017
Revises: 20261216_0016
Create Date: 2026-12-16 17:20:00.000000
"""

import sqlalchemy as sa

from alembic import op

revision = "20261216_0017"
down_revision = "20261216_0016"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.create_table(
        "item_tombstones",
        sa.Column("warehouse_id", sa.String(length=36), nullable=False),
        sa.Column("item_id", sa.String(length=36), nullable=False),
        sa.Column("purged_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.ForeignKeyConstraint(
            ["warehouse_id"],
            ["warehouses.id"],
            name="fk_item_tombstones_warehouse_id_warehouses",
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("warehouse_id", "item_id", name="pk_item_tombstones"),
    )


def downgrade() -> None:
    op.drop_table("item_tombstones")
