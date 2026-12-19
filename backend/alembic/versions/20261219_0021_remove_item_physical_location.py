"""remove item physical location and rebuild search documents

Revision ID: 20261219_0021
Revises: 20261218_0020
Create Date: 2026-12-19 00:00:00
"""

import unicodedata

import sqlalchemy as sa

from alembic import op

revision = "20261219_0021"
down_revision = "20261218_0020"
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


def _build_search_document(row, *, include_physical_location: bool) -> str:
    values = [row.name, row.description or "", *(row.aliases or []), *(row.tags or [])]
    if include_physical_location:
        values.append(row.physical_location or "")
    return " ".join(_normalize_search_text(value) for value in values if value)


def _rebuild_search_documents(connection, *, include_physical_location: bool) -> None:
    columns = [
        sa.column("id", sa.String(36)),
        sa.column("name", sa.String(160)),
        sa.column("description", sa.String(1000)),
        sa.column("aliases", sa.JSON()),
        sa.column("tags", sa.JSON()),
    ]
    if include_physical_location:
        columns.append(sa.column("physical_location", sa.String(255)))
    items = sa.table("items", *columns, sa.column("search_document", sa.Text()))
    select_columns = [items.c.id, items.c.name, items.c.description, items.c.aliases, items.c.tags]
    if include_physical_location:
        select_columns.append(items.c.physical_location)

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
                    "document": _build_search_document(
                        row,
                        include_physical_location=include_physical_location,
                    ),
                }
                for row in rows
            ],
        )
        last_id = rows[-1].id


def _drop_search_invalidation_trigger() -> None:
    if op.get_bind().dialect.name == "postgresql":
        op.execute("DROP TRIGGER IF EXISTS items_invalidate_stale_search_document ON items")
        op.execute("DROP FUNCTION IF EXISTS invalidate_stale_item_search_document()")


def _create_search_invalidation_trigger(*, include_physical_location: bool) -> None:
    if op.get_bind().dialect.name != "postgresql":
        return

    location_condition = (
        " OR NEW.physical_location IS DISTINCT FROM OLD.physical_location"
        if include_physical_location
        else ""
    )
    location_column = ", physical_location" if include_physical_location else ""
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
                {location_condition}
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
        BEFORE UPDATE OF name, description, aliases, tags{location_column} ON items
        FOR EACH ROW
        EXECUTE FUNCTION invalidate_stale_item_search_document()
        """
    )


def upgrade() -> None:
    _drop_search_invalidation_trigger()
    with op.batch_alter_table("items") as batch_op:
        batch_op.drop_column("physical_location")

    _rebuild_search_documents(op.get_bind(), include_physical_location=False)
    _create_search_invalidation_trigger(include_physical_location=False)


def downgrade() -> None:
    _drop_search_invalidation_trigger()
    with op.batch_alter_table("items") as batch_op:
        batch_op.add_column(sa.Column("physical_location", sa.String(255), nullable=True))

    _rebuild_search_documents(op.get_bind(), include_physical_location=True)
    _create_search_invalidation_trigger(include_physical_location=True)
