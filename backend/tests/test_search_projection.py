from sqlalchemy.orm import Session

from app.db.session import engine
from app.models.box import Box
from app.models.item import Item
from app.models.user import User
from app.models.warehouse import Warehouse
from app.services.search import build_search_document, normalize_search_text


def test_search_document_normalization_ignores_vowel_accents_and_preserves_enye():
    document = build_search_document(
        name="Café Año",
        description="Lámpara",
        aliases=["Año nuevo"],
        tags=["iluminación"],
        physical_location="Cajón",
    )

    assert normalize_search_text("cafe") in document
    assert normalize_search_text("lámpara") in document
    assert normalize_search_text("cajon") in document
    assert normalize_search_text("año") in document
    assert normalize_search_text("ano") not in document


def test_item_search_document_refreshes_on_create_and_text_update():
    user_id = "search-projection-user"
    warehouse_id = "search-projection-warehouse"
    box_id = "search-projection-box"
    item_id = "search-projection-item"

    with Session(bind=engine) as db:
        db.add(User(id=user_id, email="search-projection@example.invalid", password_hash="unused"))
        db.flush()
        db.add(Warehouse(id=warehouse_id, name="Projection", created_by=user_id))
        db.flush()
        db.add(
            Box(
                id=box_id,
                warehouse_id=warehouse_id,
                name="Projection box",
                qr_token="search-projection-qr-token",
                short_code="SPROJ1",
            )
        )
        db.flush()
        item = Item(
            id=item_id,
            warehouse_id=warehouse_id,
            box_id=box_id,
            name="Café grinder",
            description="Manual mill",
            aliases=["coffee grinder"],
            tags=["kitchen"],
            physical_location="Cajón 2",
        )
        db.add(item)
        db.commit()
        assert item.search_document == build_search_document(
            name="Café grinder",
            description="Manual mill",
            aliases=["coffee grinder"],
            tags=["kitchen"],
            physical_location="Cajón 2",
        )

    with Session(bind=engine) as db:
        item = db.get(Item, item_id)
        assert item is not None
        item.name = "Taza térmica"
        item.description = "Conserva el café"
        item.aliases = ["vaso aislado"]
        item.tags = ["bebidas"]
        item.physical_location = "Armario alto"
        db.commit()
        assert item.search_document == build_search_document(
            name="Taza térmica",
            description="Conserva el café",
            aliases=["vaso aislado"],
            tags=["bebidas"],
            physical_location="Armario alto",
        )
