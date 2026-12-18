"""add a configurable retry limit to medication expiry settings

Revision ID: 20261218_0020
Revises: 20261218_0019
Create Date: 2026-12-18 00:00:00
"""

import sqlalchemy as sa

from alembic import op

revision = "20261218_0020"
down_revision = "20261218_0019"
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table("medication_expiry_settings") as batch_op:
        batch_op.add_column(
            sa.Column("max_attempts", sa.Integer(), server_default="3", nullable=False)
        )
        batch_op.create_check_constraint(
            "ck_medication_expiry_max_attempts",
            "max_attempts BETWEEN 1 AND 10",
        )


def downgrade() -> None:
    with op.batch_alter_table("medication_expiry_settings") as batch_op:
        batch_op.drop_constraint("ck_medication_expiry_max_attempts", type_="check")
        batch_op.drop_column("max_attempts")
