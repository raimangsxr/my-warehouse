from datetime import datetime
from enum import Enum
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.schemas.item import normalize_highlight_note


class IntakeDraftStatus(str, Enum):
    uploaded = "uploaded"
    processing = "processing"
    ready = "ready"
    review = "review"
    rejected = "rejected"
    error = "error"
    committed = "committed"


class IntakeBatchStatus(str, Enum):
    drafting = "drafting"
    processing = "processing"
    review = "review"
    committed = "committed"


class IntakeDraftReprocessMode(str, Enum):
    photo = "photo"
    name = "name"


class IntakeDraftMedicationBoxInput(BaseModel):
    id: str | None = Field(default=None, min_length=36, max_length=36)
    expiry_month: int | None = Field(default=None, ge=1, le=12)
    expiry_year: int | None = Field(default=None, ge=1, le=9999)
    content_level: Literal["mucho", "poco"] | None = None


class IntakeDraftMedicationBoxResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    position: int
    expiry_month: int | None
    expiry_year: int | None
    content_level: Literal["mucho", "poco"] | None


class IntakeBatchCreateRequest(BaseModel):
    target_box_id: str
    name: str | None = Field(default=None, min_length=1, max_length=120)


class IntakeBatchStartRequest(BaseModel):
    retry_errors: bool = False


class IntakeBatchCommitRequest(BaseModel):
    include_review: bool = False


class IntakeDraftUpdateRequest(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=160)
    description: str | None = Field(default=None, max_length=1000)
    highlight_note: str | None = Field(default=None, max_length=40)
    tags: list[str] | None = None
    aliases: list[str] | None = None
    quantity: int | None = Field(default=None, ge=1, le=9999)
    medication_boxes: list[IntakeDraftMedicationBoxInput] | None = Field(default=None, max_length=9999)
    status: IntakeDraftStatus | None = None

    @field_validator("highlight_note", mode="before")
    @classmethod
    def clean_highlight_note(cls, value: object) -> str | None:
        return normalize_highlight_note(value)


class IntakeDraftReprocessRequest(BaseModel):
    mode: IntakeDraftReprocessMode = IntakeDraftReprocessMode.photo


class IntakeDraftResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    warehouse_id: str
    batch_id: str
    photo_url: str
    status: IntakeDraftStatus
    position: int
    name: str | None
    description: str | None
    highlight_note: str | None
    tags: list[str]
    aliases: list[str]
    confidence: float = Field(ge=0.0, le=1.0)
    warnings: list[str]
    llm_used: bool
    error_message: str | None
    processing_attempts: int
    quantity: int = Field(ge=0, le=9999)
    medication_boxes: list[IntakeDraftMedicationBoxResponse] = Field(default_factory=list)
    is_complete: bool
    can_save: bool
    committed_quantity: int = Field(ge=0, le=9999)
    created_item_id: str | None
    created_at: datetime
    updated_at: datetime


class IntakeBatchResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    warehouse_id: str
    target_box_id: str
    target_box_name: str | None = None
    target_box_kind: Literal["normal", "medication"]
    created_by: str
    name: str | None
    status: IntakeBatchStatus
    total_count: int
    processed_count: int
    committed_count: int
    started_at: datetime | None
    finished_at: datetime | None
    created_at: datetime
    updated_at: datetime
    status_counts: dict[str, int] = Field(default_factory=dict)


class IntakeBatchDetailResponse(BaseModel):
    batch: IntakeBatchResponse
    drafts: list[IntakeDraftResponse] = Field(default_factory=list)


class IntakeBatchUploadResponse(BaseModel):
    batch: IntakeBatchResponse
    drafts: list[IntakeDraftResponse] = Field(default_factory=list)
    uploaded_count: int


class IntakeBatchStartResponse(BaseModel):
    message: str
    batch: IntakeBatchResponse


class IntakeBatchCommitResponse(BaseModel):
    batch: IntakeBatchResponse
    created: int
    skipped: int
    errors: int
