from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field

PlanStatus = Literal["active", "completed", "cancelled"]
StepStatus = Literal["pending", "done", "skipped", "excluded", "conflict", "resolved"]


class ReorganizationDivisionRequest(BaseModel):
    request_id: str = Field(min_length=8, max_length=64)
    source_box_id: str = Field(min_length=1, max_length=36)
    name: str = Field(min_length=1, max_length=120)
    physical_location: str | None = Field(default=None, max_length=255)
    item_ids: list[str] = Field(default_factory=list, max_length=200)


class ReorganizationSuggestionItemSelection(BaseModel):
    item_id: str = Field(min_length=1, max_length=36)
    box_id: str = Field(min_length=1, max_length=36)
    version: int = Field(ge=1)


class ReorganizationSuggestionPlanRequest(BaseModel):
    request_id: str = Field(min_length=8, max_length=64)
    source: Literal["suggestion"]
    suggestion_id: str = Field(min_length=24, max_length=24)
    destination_box_id: str = Field(min_length=1, max_length=36)
    items: list[ReorganizationSuggestionItemSelection] = Field(min_length=1, max_length=30)


class ReorganizationStepUpdateRequest(BaseModel):
    action: Literal["exclude", "skip", "retarget", "accept_location"]
    destination_box_id: str | None = Field(default=None, min_length=1, max_length=36)


class ReorganizationConfirmationRequest(BaseModel):
    confirmation_id: str = Field(min_length=8, max_length=64)
    selected_step_ids: list[str] = Field(default_factory=list, max_length=200)


class ReorganizationUndoRequest(BaseModel):
    undo_id: str = Field(min_length=8, max_length=64)


class ReorganizationBoxSummary(BaseModel):
    id: str
    name: str
    short_code: str
    kind: Literal["normal", "medication"]
    is_inbound: bool
    deleted_at: datetime | None = None
    path: list[str] = Field(default_factory=list)
    path_ids: list[str] = Field(default_factory=list)


class ReorganizationSuggestionItemResponse(BaseModel):
    id: str
    name: str
    version: int
    box: ReorganizationBoxSummary
    evidence_terms: list[str] = Field(default_factory=list)


class ReorganizationSuggestionResponse(BaseModel):
    id: str
    items: list[ReorganizationSuggestionItemResponse]
    destination_box: ReorganizationBoxSummary
    reasons: list[str] = Field(default_factory=list)
    confidence: Literal["Alta", "Media"]
    transfers: int
    boxes_to_open: int


class ReorganizationSuggestionsResponse(BaseModel):
    suggestions: list[ReorganizationSuggestionResponse] = Field(default_factory=list)
    vocabulary_version: str


class ReorganizationItemSummary(BaseModel):
    id: str
    name: str
    photo_url: str | None = None
    version: int | None = None
    box_id: str | None = None
    deleted_at: datetime | None = None


class ReorganizationStepResponse(BaseModel):
    id: str
    item_id: str
    source_box_id: str
    destination_box_id: str
    item_version: int
    status: StepStatus
    confirmation_id: str | None = None
    group_seq: int | None = None
    undo_id: str | None = None
    conflict_reason: str | None = None
    item: ReorganizationItemSummary | None = None
    source_box: ReorganizationBoxSummary | None = None
    destination_box: ReorganizationBoxSummary | None = None
    current_box: ReorganizationBoxSummary | None = None
    current_version: int | None = None


class ReorganizationGroupResponse(BaseModel):
    id: str
    sequence: int
    source_box: ReorganizationBoxSummary
    destination_box: ReorganizationBoxSummary
    steps: list[ReorganizationStepResponse]
    requires_staging: bool = False


class ReorganizationProgress(BaseModel):
    total_steps: int
    completed_steps: int
    remaining_steps: int
    percent: int


class ReorganizationSummary(BaseModel):
    total_steps: int
    moved_items: int
    omitted_items: int
    excluded_items: int
    pending_items: int
    conflict_items: int


class ReorganizationPlanResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    warehouse_id: str
    request_id: str
    status: PlanStatus
    source_box: ReorganizationBoxSummary
    destination_box: ReorganizationBoxSummary
    version: int
    created_by: str
    closed_by: str | None = None
    created_at: datetime
    updated_at: datetime
    groups: list[ReorganizationGroupResponse] = Field(default_factory=list)
    steps: list[ReorganizationStepResponse] = Field(default_factory=list)
    progress: ReorganizationProgress
    summary: ReorganizationSummary
    can_undo: bool = False


class ReorganizationConfirmationResponse(BaseModel):
    confirmation_id: str
    applied_step_ids: list[str]
    conflict_step_ids: list[str]
    pending_step_ids: list[str]
    idempotent_replay: bool = False
    plan: ReorganizationPlanResponse


class ReorganizationConfirmationStatusResponse(BaseModel):
    confirmation_id: str
    status: Literal["applied"]
    result: ReorganizationConfirmationResponse


class ReorganizationUndoResponse(BaseModel):
    undo_id: str
    restored_step_ids: list[str]
    conflict_step_ids: list[str]
    idempotent_replay: bool = False
    plan: ReorganizationPlanResponse


class ReorganizationErrorResponse(BaseModel):
    code: str
    message: str
    step_id: str | None = None
    current_box: ReorganizationBoxSummary | None = None
    current_version: int | None = None
    suggestion: str | None = None
