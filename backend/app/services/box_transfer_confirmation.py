from __future__ import annotations

import hashlib
from collections.abc import Iterable

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.box_transfer import BoxTransfer
from app.models.membership import Membership
from app.services.box_transfer import review_box_transfer
from app.services.box_transfer_guard import lock_warehouses


def confirm_box_transfer(
    db: Session,
    *,
    origin_warehouse_id: str,
    root_box_id: str,
    destination_warehouse_id: str,
    requester_user_id: str,
    idempotency_key: str,
    fingerprint: str,
    pending_command_entity_ids: Iterable[Iterable[str]] = (),
) -> BoxTransfer:
    if origin_warehouse_id == destination_warehouse_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El destino debe ser otro almacén",
        )
    key = idempotency_key.strip()
    if not key or len(key) > 128:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Idempotency-Key debe contener entre 1 y 128 caracteres",
        )

    warehouse_ids = {origin_warehouse_id, destination_warehouse_id}
    found_warehouse_ids = lock_warehouses(db, warehouse_ids)
    if found_warehouse_ids != warehouse_ids:
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="No access to destination warehouse")

    memberships = list(
        db.scalars(
            select(Membership)
            .where(
                Membership.user_id == requester_user_id,
                Membership.warehouse_id.in_(warehouse_ids),
            )
            .order_by(Membership.warehouse_id)
            .with_for_update()
        ).all()
    )
    roles = {membership.warehouse_id: membership.role for membership in memberships}
    if any(roles.get(warehouse_id) != "administrator" for warehouse_id in warehouse_ids):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Administrator role required")

    idempotency_hash = hashlib.sha256(key.encode("utf-8")).hexdigest()
    existing = db.scalar(
        select(BoxTransfer).where(
            BoxTransfer.origin_warehouse_id == origin_warehouse_id,
            BoxTransfer.requested_by_user_id == requester_user_id,
            BoxTransfer.idempotency_key_hash == idempotency_hash,
        )
    )
    if existing is not None:
        same_request = (
            existing.destination_warehouse_id == destination_warehouse_id
            and existing.root_box_id == root_box_id
            and existing.review_fingerprint == fingerprint
        )
        if not same_request:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Idempotency-Key ya se usó para otra revisión",
            )
        return existing

    review = review_box_transfer(
        db,
        origin_warehouse_id=origin_warehouse_id,
        root_box_id=root_box_id,
        destination_warehouse_id=destination_warehouse_id,
        current_user_id=requester_user_id,
        pending_command_entity_ids=pending_command_entity_ids,
    )
    if review.blocked:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "transfer_review_blocked",
                "message": "Resuelve los bloqueos antes de confirmar el traslado.",
                "blockers": [blocker.model_dump() for blocker in review.blockers],
            },
        )
    if review.fingerprint != fingerprint:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "transfer_review_stale",
                "message": "La revisión quedó obsoleta. Revisa de nuevo el traslado.",
            },
        )

    transfer = BoxTransfer(
        origin_warehouse_id=origin_warehouse_id,
        destination_warehouse_id=destination_warehouse_id,
        root_box_id=root_box_id,
        root_box_name=review.root_box_name,
        requested_by_user_id=requester_user_id,
        idempotency_key_hash=idempotency_hash,
        review_fingerprint=fingerprint,
        status="queued",
        total_boxes=review.box_count,
        total_items=review.item_count,
        total_photos=review.photo_count,
    )
    db.add(transfer)
    db.commit()
    db.refresh(transfer)
    return transfer
