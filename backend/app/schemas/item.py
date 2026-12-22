from datetime import datetime
from enum import Enum
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.medication_box import MedicationBoxCreateRequest


def normalize_highlight_note(value: object) -> str | None:
    if value is None:
        return None
    if not isinstance(value, str):
        # Pydantic validators must raise ValueError for invalid input to become a 422.
        raise ValueError("La nota destacada debe ser texto de una sola línea.")  # noqa: TRY004
    if "\n" in value or "\r" in value:
        raise ValueError("La nota destacada debe ocupar una sola línea.")
    normalized = value.strip()
    if len(normalized) > 40:
        raise ValueError("La nota destacada admite un máximo de 40 caracteres.")
    return normalized or None


class ItemCreateRequest(BaseModel):
    box_id: str
    name: str = Field(min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=1000)
    highlight_note: str | None = Field(default=None, max_length=40)
    photo_url: str | None = Field(default=None, max_length=500)
    tags: list[str] = Field(default_factory=list)
    aliases: list[str] = Field(default_factory=list)
    medication_box: MedicationBoxCreateRequest | None = None

    @field_validator("highlight_note", mode="before")
    @classmethod
    def clean_highlight_note(cls, value: object) -> str | None:
        return normalize_highlight_note(value)


class ItemUpdateRequest(BaseModel):
    box_id: str | None = None
    name: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=1000)
    highlight_note: str | None = Field(default=None, max_length=40)
    photo_url: str | None = Field(default=None, max_length=500)
    tags: list[str] | None = None
    aliases: list[str] | None = None

    @field_validator("highlight_note", mode="before")
    @classmethod
    def clean_highlight_note(cls, value: object) -> str | None:
        return normalize_highlight_note(value)


class ItemResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    warehouse_id: str
    box_id: str
    name: str
    description: str | None
    highlight_note: str | None
    photo_url: str | None
    tags: list[str]
    aliases: list[str]
    version: int
    created_at: datetime
    updated_at: datetime
    deleted_at: datetime | None
    stock: int
    box_kind: Literal["normal", "medication"]
    next_expiry: str | None
    is_favorite: bool
    box_path: list[str]
    box_is_inbound: bool


class ItemFavoriteRequest(BaseModel):
    is_favorite: bool


class StockAdjustRequest(BaseModel):
    delta: int = Field(description="Solo +/-1 para ajuste rápido")
    command_id: str = Field(min_length=6, max_length=64)
    note: str | None = Field(default=None, max_length=255)


class StockSetRequest(BaseModel):
    target_stock: int = Field(ge=0, le=9999)
    expected_stock: int = Field(ge=0, le=9999)
    command_id: str = Field(min_length=6, max_length=64)


class ItemBatchAction(str, Enum):
    move = "move"
    favorite = "favorite"
    unfavorite = "unfavorite"
    delete = "delete"


class ItemBatchRequest(BaseModel):
    item_ids: list[str] = Field(min_length=1)
    action: ItemBatchAction
    target_box_id: str | None = None


class ItemPhotoDraftRequest(BaseModel):
    image_data_url: str = Field(min_length=32, max_length=20_000_000)


class ItemPhotoDraftResponse(BaseModel):
    name: str = Field(min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=1000)
    tags: list[str] = Field(default_factory=list)
    aliases: list[str] = Field(default_factory=list)
    confidence: float = Field(ge=0.0, le=1.0)
    warnings: list[str] = Field(default_factory=list)
    llm_used: bool = False
