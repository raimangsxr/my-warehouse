from datetime import datetime
from typing import Literal

from pydantic import BaseModel


class InventoryReportWarehouse(BaseModel):
    id: str
    name: str


class InventoryReportScopeBox(BaseModel):
    id: str
    name: str
    path: list[str]
    short_code: str
    qr_token: str
    kind: Literal["normal", "medication"]


class InventoryReportScope(BaseModel):
    kind: Literal["warehouse", "box"]
    box: InventoryReportScopeBox | None = None
    include_subboxes: bool = True


class InventoryReportSummary(BaseModel):
    box_count: int
    item_count: int
    total_units: int


class InventoryReportMedicationBox(BaseModel):
    id: str
    expiry_month: int
    expiry_year: int
    content_level: Literal["mucho", "poco"]


class InventoryReportItem(BaseModel):
    """An item as shown in a report: aliases, favorites and stock history are deliberately absent."""

    id: str
    name: str
    description: str | None
    highlight_note: str | None
    photo_url: str | None
    tags: list[str]
    stock: int
    created_at: datetime
    updated_at: datetime
    medication_boxes: list[InventoryReportMedicationBox]


class InventoryReportBox(BaseModel):
    id: str
    name: str
    path: list[str]
    depth: int
    kind: Literal["normal", "medication"]
    is_inbound: bool
    items: list[InventoryReportItem]


class InventoryReportResponse(BaseModel):
    generated_at: datetime
    generated_by: str
    warehouse: InventoryReportWarehouse
    scope: InventoryReportScope
    summary: InventoryReportSummary
    boxes: list[InventoryReportBox]
