from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


class MedicationBoxCreateRequest(BaseModel):
    expiry_month: int = Field(ge=1, le=12)
    expiry_year: int = Field(ge=1, le=9999)
    content_level: Literal["mucho", "poco"]
    command_id: str = Field(min_length=6, max_length=64)


class MedicationBoxUpdateRequest(BaseModel):
    content_level: Literal["mucho", "poco"]


class MedicationBoxRemoveRequest(BaseModel):
    command_id: str = Field(min_length=6, max_length=64)


class MedicationBoxResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    warehouse_id: str
    item_id: str
    expiry_month: int
    expiry_year: int
    content_level: Literal["mucho", "poco"]
    version: int
    created_at: datetime
    updated_at: datetime
    removed_at: datetime | None


class MedicationBoxActionResponse(BaseModel):
    medication_box: MedicationBoxResponse
    stock: int
