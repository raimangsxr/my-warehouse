from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field


class BoxTransferPendingCommand(BaseModel):
    entity_ids: list[str] = Field(default_factory=list, max_length=10)


class BoxTransferReviewRequest(BaseModel):
    destination_warehouse_id: str = Field(min_length=1, max_length=36)
    pending_commands: list[BoxTransferPendingCommand] = Field(default_factory=list, max_length=10_000)


class BoxTransferConfirmRequest(BaseModel):
    destination_warehouse_id: str = Field(min_length=1, max_length=36)
    fingerprint: str = Field(min_length=64, max_length=64)
    pending_commands: list[BoxTransferPendingCommand] = Field(default_factory=list, max_length=10_000)


class BoxTransferReviewBlocker(BaseModel):
    code: Literal[
        "protected_inbound_box",
        "active_reorganization",
        "overlapping_transfer",
        "shared_media_active_transfer",
        "intake_processing",
        "pending_offline_commands",
    ]
    message: str
    plan_id: str | None = None


class BoxTransferReviewResponse(BaseModel):
    origin_warehouse_id: str
    destination_warehouse_id: str
    destination_warehouse_name: str
    root_box_id: str
    root_box_name: str
    box_count: int
    item_count: int
    deleted_item_count: int
    photo_count: int
    duplicate_top_level_names: list[str]
    intake_batch_count: int
    unsaved_draft_count: int
    pending_offline_command_count: int
    arrival_parent_box_id: None = None
    fingerprint: str
    blockers: list[BoxTransferReviewBlocker]
    blocked: bool


class BoxTransferAcceptedResponse(BaseModel):
    id: str
    origin_warehouse_id: str
    destination_warehouse_id: str
    root_box_id: str
    root_box_name: str
    status: Literal["queued", "preparing", "committing", "completed", "failed"]
    total_boxes: int
    prepared_boxes: int
    total_items: int
    prepared_items: int
    total_photos: int
    prepared_photos: int
    error_message: str | None


class BoxTransferProgressResponse(BaseModel):
    id: str
    origin_warehouse_id: str
    destination_warehouse_id: str | None
    root_box_id: str
    root_box_name: str
    status: str
    total_boxes: int
    prepared_boxes: int
    total_items: int
    prepared_items: int
    total_photos: int
    prepared_photos: int
    error_message: str | None
    created_at: datetime
    started_at: datetime | None
    finished_at: datetime | None
