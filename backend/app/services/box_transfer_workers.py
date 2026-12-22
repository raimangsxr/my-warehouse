from __future__ import annotations

import logging
import threading
import time
from dataclasses import dataclass

from sqlalchemy import select

from app.db.session import SessionLocal
from app.models.box_transfer import BoxTransfer
from app.services.box_transfer import ACTIVE_BOX_TRANSFER_STATUSES
from app.services.box_transfer_worker import process_box_transfer

logger = logging.getLogger(__name__)

_WORKERS_LOCK = threading.Lock()
_ACTIVE_WORKERS: dict[str, BoxTransferWorkerHandle] = {}
_CLEANUP_RETRY_SECONDS = 10.0


@dataclass
class BoxTransferWorkerHandle:
    transfer_id: str
    stop_requested: threading.Event
    thread: threading.Thread | None = None


def ensure_box_transfer_worker(transfer_id: str) -> bool:
    """Start at most one local worker per transfer in this API process."""
    with _WORKERS_LOCK:
        existing = _ACTIVE_WORKERS.get(transfer_id)
        if existing is not None and existing.thread is not None and existing.thread.is_alive():
            return False

        handle = BoxTransferWorkerHandle(transfer_id=transfer_id, stop_requested=threading.Event())
        thread = threading.Thread(
            target=_run_worker,
            args=(handle,),
            daemon=True,
            name=f"box-transfer-{transfer_id[:8]}",
        )
        handle.thread = thread
        _ACTIVE_WORKERS[transfer_id] = handle

    thread.start()
    logger.info("Box transfer worker registered transfer_id=%s", transfer_id)
    return True


def resume_box_transfers() -> int:
    """Queue persisted work after startup, including post-commit media cleanup."""
    with SessionLocal() as db:
        transfer_ids = list(
            db.scalars(
                select(BoxTransfer.id).where(
                    BoxTransfer.status.in_(ACTIVE_BOX_TRANSFER_STATUSES)
                    | (
                        (BoxTransfer.status == "completed")
                        & BoxTransfer.media_cleanup_completed_at.is_(None)
                    )
                )
            ).all()
        )
    return sum(ensure_box_transfer_worker(transfer_id) for transfer_id in transfer_ids)


def shutdown_box_transfer_workers(*, timeout_seconds: float = 5.0) -> None:
    """Wait for in-flight work during shutdown; persisted rows remain resumable."""
    with _WORKERS_LOCK:
        handles = list(_ACTIVE_WORKERS.values())

    deadline = time.monotonic() + max(timeout_seconds, 0.0)
    for handle in handles:
        handle.stop_requested.set()
        remaining = max(0.0, deadline - time.monotonic())
        if handle.thread is not None and handle.thread.is_alive():
            handle.thread.join(timeout=remaining)


def _run_worker(handle: BoxTransferWorkerHandle) -> None:
    try:
        while not handle.stop_requested.is_set():
            process_box_transfer(handle.transfer_id)
            if handle.stop_requested.is_set() or not _cleanup_is_pending(handle.transfer_id):
                break
            if handle.stop_requested.wait(_CLEANUP_RETRY_SECONDS):
                break
    finally:
        with _WORKERS_LOCK:
            if _ACTIVE_WORKERS.get(handle.transfer_id) is handle:
                _ACTIVE_WORKERS.pop(handle.transfer_id, None)


def _cleanup_is_pending(transfer_id: str) -> bool:
    with SessionLocal() as db:
        transfer = db.get(BoxTransfer, transfer_id)
        return bool(
            transfer is not None
            and transfer.status == "completed"
            and transfer.media_cleanup_completed_at is None
        )
