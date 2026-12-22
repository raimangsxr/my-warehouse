from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator

from app.schemas.item import normalize_highlight_note


class ExportWarehouse(BaseModel):
    id: str
    name: str


class ExportBox(BaseModel):
    id: str
    parent_box_id: str | None
    name: str
    description: str | None
    physical_location: str | None
    short_code: str
    qr_token: str
    is_inbound: bool = False
    kind: Literal["normal", "medication"] = "normal"
    version: int
    deleted_at: datetime | None


class ExportItem(BaseModel):
    id: str
    box_id: str
    name: str
    description: str | None
    highlight_note: str | None = None
    photo_url: str | None
    tags: list[str]
    aliases: list[str]
    version: int
    deleted_at: datetime | None

    @field_validator("highlight_note", mode="before")
    @classmethod
    def clean_highlight_note(cls, value: object) -> str | None:
        return normalize_highlight_note(value)


class ExportStockMovement(BaseModel):
    id: str
    item_id: str
    delta: int
    command_id: str
    note: str | None
    created_at: datetime


class ExportMedicationBox(BaseModel):
    id: str
    item_id: str
    expiry_month: int = Field(ge=1, le=12)
    expiry_year: int = Field(ge=1, le=9999)
    content_level: Literal["mucho", "poco"]
    create_command_id: str = Field(min_length=6, max_length=64)
    version: int = Field(ge=1)
    created_by: str
    updated_by: str | None
    removed_by: str | None
    created_at: datetime
    updated_at: datetime
    removed_at: datetime | None


class WarehouseExportResponse(BaseModel):
    schema_version: Literal[2] = 2
    exported_at: datetime
    warehouse: ExportWarehouse
    boxes: list[ExportBox]
    items: list[ExportItem]
    stock_movements: list[ExportStockMovement]
    medication_boxes: list[ExportMedicationBox]


class WarehouseImportRequest(BaseModel):
    schema_version: Literal[1, 2] = 1
    warehouse: ExportWarehouse
    boxes: list[ExportBox] = Field(default_factory=list)
    items: list[ExportItem] = Field(default_factory=list)
    stock_movements: list[ExportStockMovement] | None = None
    medication_boxes: list[ExportMedicationBox] | None = None


class WarehouseImportResponse(BaseModel):
    message: str
    boxes_upserted: int
    items_upserted: int
    stock_movements_upserted: int
    medication_boxes_upserted: int
