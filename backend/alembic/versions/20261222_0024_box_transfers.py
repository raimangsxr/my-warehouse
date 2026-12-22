"""persist cross-warehouse box transfers and origin-only command markers

Revision ID: 20261222_0024
Revises: 20261222_0023
Create Date: 2026-12-22 13:00:00
"""

import sqlalchemy as sa

from alembic import op

revision = "20261222_0024"
down_revision = "20261222_0023"
branch_labels = None
depends_on = None


def upgrade() -> None:
    op.add_column("sync_conflicts", sa.Column("reason", sa.String(length=64), nullable=True))
    op.create_table(
        "private_media_uploads",
        sa.Column("warehouse_id", sa.String(length=36), nullable=False),
        sa.Column("relative_path", sa.String(length=512), nullable=False),
        sa.Column("uploaded_by", sa.String(length=36), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["uploaded_by"], ["users.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["warehouse_id"], ["warehouses.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("warehouse_id", "relative_path", name="pk_private_media_uploads"),
    )
    op.create_index(
        "ix_private_media_uploads_expires_at",
        "private_media_uploads",
        ["expires_at"],
    )
    op.create_table(
        "box_transfers",
        sa.Column("origin_warehouse_id", sa.String(length=36), nullable=False),
        sa.Column("destination_warehouse_id", sa.String(length=36), nullable=False),
        sa.Column("root_box_id", sa.String(length=36), nullable=False),
        sa.Column("root_box_name", sa.String(length=120), server_default="", nullable=False),
        sa.Column("requested_by_user_id", sa.String(length=36), nullable=False),
        sa.Column("idempotency_key_hash", sa.String(length=64), nullable=False),
        sa.Column("review_fingerprint", sa.String(length=64), nullable=False),
        sa.Column("status", sa.String(length=16), server_default="queued", nullable=False),
        sa.Column("total_boxes", sa.Integer(), server_default="0", nullable=False),
        sa.Column("prepared_boxes", sa.Integer(), server_default="0", nullable=False),
        sa.Column("total_items", sa.Integer(), server_default="0", nullable=False),
        sa.Column("prepared_items", sa.Integer(), server_default="0", nullable=False),
        sa.Column("total_photos", sa.Integer(), server_default="0", nullable=False),
        sa.Column("prepared_photos", sa.Integer(), server_default="0", nullable=False),
        sa.Column("error_message", sa.String(length=500), nullable=True),
        sa.Column("started_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("finished_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("media_manifest_json", sa.JSON(), server_default=sa.text("'{}'::json"), nullable=False),
        sa.Column("media_cleanup_completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.CheckConstraint(
            "status IN ('queued', 'preparing', 'committing', 'completed', 'failed')",
            name="ck_box_transfers_status",
        ),
        sa.CheckConstraint(
            "total_boxes >= 0 AND prepared_boxes BETWEEN 0 AND total_boxes",
            name="ck_box_transfers_box_progress",
        ),
        sa.CheckConstraint(
            "total_items >= 0 AND prepared_items BETWEEN 0 AND total_items",
            name="ck_box_transfers_item_progress",
        ),
        sa.CheckConstraint(
            "total_photos >= 0 AND prepared_photos BETWEEN 0 AND total_photos",
            name="ck_box_transfers_photo_progress",
        ),
        sa.ForeignKeyConstraint(
            ["destination_warehouse_id"], ["warehouses.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["origin_warehouse_id"], ["warehouses.id"], ondelete="CASCADE"
        ),
        sa.ForeignKeyConstraint(
            ["requested_by_user_id"], ["users.id"], ondelete="RESTRICT"
        ),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint(
            "origin_warehouse_id",
            "requested_by_user_id",
            "idempotency_key_hash",
            name="uq_box_transfers_idempotency",
        ),
    )
    op.create_index(
        "ix_box_transfers_origin_status",
        "box_transfers",
        ["origin_warehouse_id", "status"],
    )
    op.create_index(
        "ix_box_transfers_destination_status",
        "box_transfers",
        ["destination_warehouse_id", "status"],
    )
    op.create_index(
        "ix_box_transfers_origin_root_status",
        "box_transfers",
        ["origin_warehouse_id", "root_box_id", "status"],
    )

    op.create_table(
        "transferred_entity_markers",
        sa.Column("warehouse_id", sa.String(length=36), nullable=False),
        sa.Column("entity_type", sa.String(length=8), nullable=False),
        sa.Column("entity_id", sa.String(length=36), nullable=False),
        sa.Column("entity_name", sa.String(length=160), nullable=False),
        sa.Column("transferred_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.CheckConstraint(
            "entity_type IN ('box', 'item')", name="ck_transferred_entity_markers_type"
        ),
        sa.ForeignKeyConstraint(["warehouse_id"], ["warehouses.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint(
            "warehouse_id", "entity_type", "entity_id", name="pk_transferred_entity_markers"
        ),
    )
    op.create_index(
        "ix_transferred_entity_markers_entity",
        "transferred_entity_markers",
        ["entity_type", "entity_id"],
    )


def downgrade() -> None:
    op.drop_index("ix_transferred_entity_markers_entity", table_name="transferred_entity_markers")
    op.drop_table("transferred_entity_markers")
    op.drop_index("ix_box_transfers_origin_root_status", table_name="box_transfers")
    op.drop_index("ix_box_transfers_destination_status", table_name="box_transfers")
    op.drop_index("ix_box_transfers_origin_status", table_name="box_transfers")
    op.drop_table("box_transfers")
    op.drop_index("ix_private_media_uploads_expires_at", table_name="private_media_uploads")
    op.drop_table("private_media_uploads")
    op.drop_column("sync_conflicts", "reason")
