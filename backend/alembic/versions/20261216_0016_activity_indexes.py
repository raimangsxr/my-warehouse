"""add activity indexes for the readable, filterable activity feed

Revision ID: 20261216_0016
Revises: 20261212_0015
Create Date: 2026-12-16 12:00:00
"""

from alembic import op

revision = "20261216_0016"
down_revision = "20261212_0015"
branch_labels = None
depends_on = None


def upgrade() -> None:
    # Only indexes: the feed pages by (created_at, id) and the item detail filters by entity.
    op.create_index(
        "ix_activity_events_warehouse_created_id",
        "activity_events",
        ["warehouse_id", "created_at", "id"],
    )
    op.create_index(
        "ix_activity_events_warehouse_entity_created",
        "activity_events",
        ["warehouse_id", "entity_id", "created_at"],
    )


def downgrade() -> None:
    op.drop_index("ix_activity_events_warehouse_entity_created", table_name="activity_events")
    op.drop_index("ix_activity_events_warehouse_created_id", table_name="activity_events")
