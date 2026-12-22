from fastapi import APIRouter

from app.api.v1.endpoints import (
    auth,
    box_transfers,
    boxes,
    intake,
    items,
    medication_boxes,
    photos,
    private_media,
    reorganization,
    reports,
    settings,
    sync,
    tags,
    transfer,
    warehouses,
)
from app.api.v1.endpoints.box_transfers import progress_router as box_transfer_progress_router

api_router = APIRouter()
api_router.include_router(auth.router)
api_router.include_router(warehouses.router)
api_router.include_router(warehouses.invites_router)
api_router.include_router(boxes.router)
api_router.include_router(boxes.qr_router)
api_router.include_router(box_transfers.router)
api_router.include_router(box_transfer_progress_router)
api_router.include_router(reorganization.router)
api_router.include_router(reports.router)
api_router.include_router(items.router)
api_router.include_router(medication_boxes.router)
api_router.include_router(intake.router)
api_router.include_router(photos.router)
api_router.include_router(private_media.router)
api_router.include_router(settings.router)
api_router.include_router(tags.router)
api_router.include_router(sync.router)
api_router.include_router(transfer.router)
