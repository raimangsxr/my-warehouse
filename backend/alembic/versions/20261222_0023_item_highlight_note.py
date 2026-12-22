"""add a single-line highlighted note to items and intake drafts

Revision ID: 20261222_0023
Revises: 20261219_0022
Create Date: 2026-12-22 12:00:00
"""

import unicodedata

import sqlalchemy as sa

from alembic import op

revision = "20261222_0023"
down_revision = "20261219_0022"
branch_labels = None
depends_on = None


def _normalize_search_text(value: str) -> str:
    decomposed = unicodedata.normalize("NFD", value.casefold())
    normalized: list[str] = []
    for character in decomposed:
        if unicodedata.category(character) == "Mn":
            if character == "\u0303" and normalized and normalized[-1] == "n":
                normalized.append(character)
            continue
        normalized.append(character)
    return "".join(normalized)


def _build_search_document(row, *, include_highlight_note: bool) -> str:
    values = [row.name, row.description or ""]
    if include_highlight_note:
        values.append(row.highlight_note or "")
    values.extend([*(row.aliases or []), *(row.tags or [])])
    return " ".join(_normalize_search_text(value) for value in values if value)


def _rebuild_search_documents(connection, *, include_highlight_note: bool) -> None:
    columns = [
        sa.column("id", sa.String(36)),
        sa.column("name", sa.String(160)),
        sa.column("description", sa.String(1000)),
    ]
    if include_highlight_note:
        columns.append(sa.column("highlight_note", sa.String(40)))
    columns.extend([sa.column("aliases", sa.JSON()), sa.column("tags", sa.JSON())])
    items = sa.table("items", *columns, sa.column("search_document", sa.Text()))
    select_columns = [items.c.id, items.c.name, items.c.description]
    if include_highlight_note:
        select_columns.append(items.c.highlight_note)
    select_columns.extend([items.c.aliases, items.c.tags])

    update_document = (
        sa.update(items)
        .where(items.c.id == sa.bindparam("item_id"))
        .values(search_document=sa.bindparam("document"))
    )
    last_id = ""
    while True:
        rows = connection.execute(
            sa.select(*select_columns)
            .where(items.c.id > last_id)
            .order_by(items.c.id)
            .limit(500)
        ).all()
        if not rows:
            break
        connection.execute(
            update_document,
            [
                {
                    "item_id": row.id,
                    "document": _build_search_document(row, include_highlight_note=include_highlight_note),
                }
                for row in rows
            ],
        )
        last_id = rows[-1].id


def _drop_search_invalidation_trigger() -> None:
    if op.get_bind().dialect.name == "postgresql":
        op.execute("DROP TRIGGER IF EXISTS items_invalidate_stale_search_document ON items")
        op.execute("DROP FUNCTION IF EXISTS invalidate_stale_item_search_document()")


def _create_search_invalidation_trigger(*, include_highlight_note: bool) -> None:
    if op.get_bind().dialect.name != "postgresql":
        return
    note_condition = (
        " OR NEW.highlight_note IS DISTINCT FROM OLD.highlight_note" if include_highlight_note else ""
    )
    note_column = ", highlight_note" if include_highlight_note else ""
    op.execute(
        f"""
        CREATE OR REPLACE FUNCTION invalidate_stale_item_search_document()
        RETURNS trigger
        LANGUAGE plpgsql
        AS $$
        BEGIN
            IF (
                NEW.name IS DISTINCT FROM OLD.name
                OR NEW.description IS DISTINCT FROM OLD.description
                OR NEW.aliases::text IS DISTINCT FROM OLD.aliases::text
                OR NEW.tags::text IS DISTINCT FROM OLD.tags::text
                {note_condition}
            ) AND NEW.search_document IS NOT DISTINCT FROM OLD.search_document THEN
                NEW.search_document := NULL;
            END IF;
            RETURN NEW;
        END;
        $$
        """
    )
    op.execute(
        f"""
        CREATE TRIGGER items_invalidate_stale_search_document
        BEFORE UPDATE OF name, description, aliases, tags{note_column} ON items
        FOR EACH ROW
        EXECUTE FUNCTION invalidate_stale_item_search_document()
        """
    )


def upgrade() -> None:
    _drop_search_invalidation_trigger()
    with op.batch_alter_table("items") as batch_op:
        batch_op.add_column(sa.Column("highlight_note", sa.String(length=40), nullable=True))
    with op.batch_alter_table("intake_drafts") as batch_op:
        batch_op.add_column(sa.Column("highlight_note", sa.String(length=40), nullable=True))

    op.create_table(
        "stock_set_commands",
        sa.Column("warehouse_id", sa.String(length=36), nullable=False),
        sa.Column("item_id", sa.String(length=36), nullable=False),
        sa.Column("command_id", sa.String(length=64), nullable=False),
        sa.Column("expected_stock", sa.Integer(), nullable=False),
        sa.Column("target_stock", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False),
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.CheckConstraint("expected_stock BETWEEN 0 AND 9999", name="ck_stock_set_expected_range"),
        sa.CheckConstraint("target_stock BETWEEN 0 AND 9999", name="ck_stock_set_target_range"),
        sa.ForeignKeyConstraint(["item_id"], ["items.id"], ondelete="CASCADE"),
        sa.ForeignKeyConstraint(["warehouse_id"], ["warehouses.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
        sa.UniqueConstraint("item_id", "command_id", name="uq_stock_set_commands_item_command"),
    )
    op.create_index("ix_stock_set_commands_warehouse_id", "stock_set_commands", ["warehouse_id"])
    op.create_index("ix_stock_set_commands_item_id", "stock_set_commands", ["item_id"])

    _rebuild_search_documents(op.get_bind(), include_highlight_note=True)
    _create_search_invalidation_trigger(include_highlight_note=True)


def downgrade() -> None:
    _drop_search_invalidation_trigger()
    _rebuild_search_documents(op.get_bind(), include_highlight_note=False)
    with op.batch_alter_table("intake_drafts") as batch_op:
        batch_op.drop_column("highlight_note")
    with op.batch_alter_table("items") as batch_op:
        batch_op.drop_column("highlight_note")
    op.drop_table("stock_set_commands")
    _create_search_invalidation_trigger(include_highlight_note=False)
