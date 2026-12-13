"""add normalized item search document and trigram indexes

Revision ID: 20261212_0015
Revises: 20260820_0014
Create Date: 2026-12-12 12:00:00
"""

import unicodedata

import sqlalchemy as sa

from alembic import op

revision = "20261212_0015"
down_revision = "20260820_0014"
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


def _build_search_document(row) -> str:
    values = [
        row.name,
        row.description or "",
        *(row.aliases or []),
        *(row.tags or []),
        row.physical_location or "",
    ]
    return " ".join(_normalize_search_text(value) for value in values if value)


def _backfill_search_documents(connection) -> None:
    items = sa.table(
        "items",
        sa.column("id", sa.String(36)),
        sa.column("name", sa.String(160)),
        sa.column("description", sa.String(1000)),
        sa.column("aliases", sa.JSON()),
        sa.column("tags", sa.JSON()),
        sa.column("physical_location", sa.String(255)),
        sa.column("search_document", sa.Text()),
    )
    update_document = (
        sa.update(items)
        .where(items.c.id == sa.bindparam("item_id"))
        .where(items.c.search_document.is_(None))
        .values(search_document=sa.bindparam("document"))
    )
    last_id = ""
    while True:
        rows = connection.execute(
            sa.select(
                items.c.id,
                items.c.name,
                items.c.description,
                items.c.aliases,
                items.c.tags,
                items.c.physical_location,
            )
            .where(items.c.search_document.is_(None))
            .where(items.c.id > last_id)
            .order_by(items.c.id)
            .limit(500)
        ).all()
        if not rows:
            break

        connection.execute(
            update_document,
            [
                {"item_id": row.id, "document": _build_search_document(row)}
                for row in rows
            ],
        )
        last_id = rows[-1].id


def upgrade() -> None:
    connection = op.get_bind()
    op.execute("CREATE EXTENSION IF NOT EXISTS pg_trgm")
    op.execute("ALTER TABLE items ADD COLUMN IF NOT EXISTS search_document TEXT")

    _backfill_search_documents(connection)

    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_items_search_document_trgm "
        "ON items USING gin (search_document gin_trgm_ops)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_items_name_lower_trgm "
        "ON items USING gin (lower(name) gin_trgm_ops)"
    )
    op.execute(
        "CREATE INDEX IF NOT EXISTS ix_items_warehouse_search_document_null "
        "ON items (warehouse_id) WHERE search_document IS NULL"
    )
    op.execute(
        """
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
                OR NEW.physical_location IS DISTINCT FROM OLD.physical_location
            ) AND NEW.search_document IS NOT DISTINCT FROM OLD.search_document THEN
                NEW.search_document := NULL;
            END IF;
            RETURN NEW;
        END;
        $$
        """
    )
    op.execute(
        """
        CREATE OR REPLACE TRIGGER items_invalidate_stale_search_document
        BEFORE UPDATE OF name, description, aliases, tags, physical_location ON items
        FOR EACH ROW
        EXECUTE FUNCTION invalidate_stale_item_search_document()
        """
    )


def downgrade() -> None:
    op.execute("DROP TRIGGER IF EXISTS items_invalidate_stale_search_document ON items")
    op.execute("DROP FUNCTION IF EXISTS invalidate_stale_item_search_document()")
    op.execute("DROP INDEX IF EXISTS ix_items_warehouse_search_document_null")
    op.execute("DROP INDEX IF EXISTS ix_items_name_lower_trgm")
    op.execute("DROP INDEX IF EXISTS ix_items_search_document_trgm")
    op.execute("ALTER TABLE items DROP COLUMN IF EXISTS search_document")
