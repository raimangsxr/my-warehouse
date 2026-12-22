from datetime import UTC, datetime, timedelta

from fastapi import APIRouter, Depends, Header, HTTPException, Response, status
from sqlalchemy import and_, or_, select
from sqlalchemy.orm import Session

from app.api.deps import (
    get_current_user,
    require_warehouse_administrator,
    require_warehouse_membership,
)
from app.db.session import get_db
from app.models.box_transfer import BoxTransfer
from app.models.membership import Membership
from app.models.user import User
from app.schemas.box_transfer import (
    BoxTransferAcceptedResponse,
    BoxTransferConfirmRequest,
    BoxTransferProgressResponse,
    BoxTransferReviewRequest,
    BoxTransferReviewResponse,
)
from app.services.box_transfer import ACTIVE_BOX_TRANSFER_STATUSES, review_box_transfer
from app.services.box_transfer_confirmation import confirm_box_transfer
from app.services.box_transfer_worker import discard_failed_box_transfer
from app.services.box_transfer_workers import ensure_box_transfer_worker

router = APIRouter(prefix="/warehouses/{warehouse_id}/boxes", tags=["box transfers"])


@router.post("/{box_id}/transfer-review", response_model=BoxTransferReviewResponse)
def review_transfer(
    warehouse_id: str,
    box_id: str,
    payload: BoxTransferReviewRequest,
    _origin_membership=Depends(require_warehouse_administrator),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BoxTransferReviewResponse:
    try:
        return review_box_transfer(
            db,
            origin_warehouse_id=warehouse_id,
            root_box_id=box_id,
            destination_warehouse_id=payload.destination_warehouse_id,
            current_user_id=current_user.id,
            pending_command_entity_ids=[command.entity_ids for command in payload.pending_commands],
        )
    except ValueError as exc:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=str(exc)) from exc
    except PermissionError as exc:
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator role required in destination warehouse",
        ) from exc
    except LookupError as exc:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Box not found") from exc


@router.post(
    "/{box_id}/transfer",
    response_model=BoxTransferAcceptedResponse,
    status_code=status.HTTP_202_ACCEPTED,
)
def start_transfer(
    warehouse_id: str,
    box_id: str,
    payload: BoxTransferConfirmRequest,
    idempotency_key: str = Header(alias="Idempotency-Key", min_length=1, max_length=128),
    _origin_membership=Depends(require_warehouse_administrator),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BoxTransferAcceptedResponse:
    transfer = confirm_box_transfer(
        db,
        origin_warehouse_id=warehouse_id,
        root_box_id=box_id,
        destination_warehouse_id=payload.destination_warehouse_id,
        requester_user_id=current_user.id,
        idempotency_key=idempotency_key,
        fingerprint=payload.fingerprint,
        pending_command_entity_ids=[command.entity_ids for command in payload.pending_commands],
    )
    ensure_box_transfer_worker(transfer.id)
    return BoxTransferAcceptedResponse(
        id=transfer.id,
        origin_warehouse_id=transfer.origin_warehouse_id,
        destination_warehouse_id=transfer.destination_warehouse_id,
        root_box_id=transfer.root_box_id,
        root_box_name=transfer.root_box_name,
        status=transfer.status,
        total_boxes=transfer.total_boxes,
        prepared_boxes=transfer.prepared_boxes,
        total_items=transfer.total_items,
        prepared_items=transfer.prepared_items,
        total_photos=transfer.total_photos,
        prepared_photos=transfer.prepared_photos,
        error_message=transfer.error_message,
    )


progress_router = APIRouter(prefix="/warehouses/{warehouse_id}/transfers", tags=["box transfers"])


def _progress_response(transfer: BoxTransfer, *, destination_visible: bool) -> BoxTransferProgressResponse:
    return BoxTransferProgressResponse(
        id=transfer.id,
        origin_warehouse_id=transfer.origin_warehouse_id,
        destination_warehouse_id=transfer.destination_warehouse_id if destination_visible else None,
        root_box_id=transfer.root_box_id,
        root_box_name=transfer.root_box_name,
        status=transfer.status,
        total_boxes=transfer.total_boxes,
        prepared_boxes=transfer.prepared_boxes,
        total_items=transfer.total_items,
        prepared_items=transfer.prepared_items,
        total_photos=transfer.total_photos,
        prepared_photos=transfer.prepared_photos,
        error_message=transfer.error_message,
        created_at=transfer.created_at,
        started_at=transfer.started_at,
        finished_at=transfer.finished_at,
    )


@progress_router.get("", response_model=list[BoxTransferProgressResponse])
def list_transfer_progress(
    warehouse_id: str,
    _membership=Depends(require_warehouse_membership),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[BoxTransferProgressResponse]:
    transfers = list(
        db.scalars(
            select(BoxTransfer)
            .where(
                (BoxTransfer.origin_warehouse_id == warehouse_id)
                | (BoxTransfer.destination_warehouse_id == warehouse_id),
                or_(
                    BoxTransfer.status.in_((*ACTIVE_BOX_TRANSFER_STATUSES, "failed")),
                    and_(
                        BoxTransfer.status == "completed",
                        BoxTransfer.finished_at >= datetime.now(UTC) - timedelta(minutes=10),
                    ),
                ),
            )
            .order_by(BoxTransfer.created_at.desc())
            .limit(50)
        ).all()
    )
    destination_ids = {row.destination_warehouse_id for row in transfers}
    accessible_destinations = set(
        db.scalars(
            select(Membership.warehouse_id).where(
                Membership.user_id == current_user.id,
                Membership.warehouse_id.in_(destination_ids),
            )
        ).all()
    ) if destination_ids else set()
    return [
        _progress_response(row, destination_visible=row.destination_warehouse_id in accessible_destinations)
        for row in transfers
    ]


@progress_router.get("/{transfer_id}", response_model=BoxTransferProgressResponse)
def get_transfer_progress(
    warehouse_id: str,
    transfer_id: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> BoxTransferProgressResponse:
    transfer = db.get(BoxTransfer, transfer_id)
    if transfer is None or warehouse_id not in {
        transfer.origin_warehouse_id,
        transfer.destination_warehouse_id,
    }:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transfer not found")

    memberships = list(
        db.scalars(
            select(Membership).where(
                Membership.user_id == current_user.id,
                Membership.warehouse_id.in_((transfer.origin_warehouse_id, transfer.destination_warehouse_id)),
            )
        ).all()
    )
    membership_ids = {row.warehouse_id for row in memberships}
    if warehouse_id not in membership_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No access to warehouse")

    visible_destination_id = (
        transfer.destination_warehouse_id
        if transfer.destination_warehouse_id in membership_ids
        else None
    )
    return _progress_response(transfer, destination_visible=visible_destination_id is not None)


@progress_router.delete("/{transfer_id}", status_code=status.HTTP_204_NO_CONTENT)
def discard_transfer(
    warehouse_id: str,
    transfer_id: str,
    _membership=Depends(require_warehouse_administrator),
    db: Session = Depends(get_db),
) -> Response:
    transfer = db.get(BoxTransfer, transfer_id)
    if transfer is None or transfer.origin_warehouse_id != warehouse_id:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transfer not found")
    if transfer.status != "failed":
        raise HTTPException(status_code=status.HTTP_409_CONFLICT, detail="Only failed transfers can be discarded")
    try:
        discard_failed_box_transfer(db, transfer)
    except Exception as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_500_INTERNAL_SERVER_ERROR, detail="Could not clean failed transfer") from exc
    return Response(status_code=status.HTTP_204_NO_CONTENT)
