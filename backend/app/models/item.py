from datetime import datetime

from sqlalchemy import JSON, ForeignKey, Integer, String, Text, event
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.models.base import Base, TimestampMixin, UUIDPrimaryKeyMixin
from app.services.search import build_search_document


class Item(UUIDPrimaryKeyMixin, TimestampMixin, Base):
    __tablename__ = "items"

    warehouse_id: Mapped[str] = mapped_column(String(36), ForeignKey("warehouses.id"), index=True)
    box_id: Mapped[str] = mapped_column(String(36), ForeignKey("boxes.id"), index=True)
    name: Mapped[str] = mapped_column(String(160), index=True)
    description: Mapped[str | None] = mapped_column(String(1000), nullable=True)
    highlight_note: Mapped[str | None] = mapped_column(String(40), nullable=True)
    photo_url: Mapped[str | None] = mapped_column(String(500), nullable=True)
    tags: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    aliases: Mapped[list[str]] = mapped_column(JSON, default=list, nullable=False)
    search_document: Mapped[str | None] = mapped_column(Text, nullable=True)
    version: Mapped[int] = mapped_column(Integer, default=1, nullable=False)
    deleted_at: Mapped[datetime | None] = mapped_column(nullable=True, index=True)

    warehouse = relationship("Warehouse", back_populates="items")
    box = relationship("Box", back_populates="items")
    favorites = relationship("ItemFavorite", back_populates="item", cascade="all, delete-orphan")
    stock_movements = relationship("StockMovement", back_populates="item", cascade="all, delete-orphan")
    stock_set_commands = relationship("StockSetCommand", back_populates="item", cascade="all, delete-orphan")
    medication_boxes = relationship(
        "MedicationBox", back_populates="item", cascade="all, delete-orphan"
    )


@event.listens_for(Item, "before_insert")
@event.listens_for(Item, "before_update")
def refresh_item_search_document(_mapper, _connection, item: Item) -> None:
    item.search_document = build_search_document(
        name=item.name,
        description=item.description,
        highlight_note=item.highlight_note,
        aliases=item.aliases,
        tags=item.tags,
    )
