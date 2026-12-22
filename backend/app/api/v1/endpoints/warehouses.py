import logging
import secrets
from datetime import timedelta

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import and_, func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import (
    get_current_user,
    require_warehouse_administrator,
    require_warehouse_membership,
)
from app.core.config import settings
from app.db.session import get_db
from app.models.activity_event import ActivityEvent
from app.models.box import Box
from app.models.intake_batch import IntakeBatch
from app.models.item import Item
from app.models.membership import (
    WAREHOUSE_ROLE_ADMINISTRATOR,
    WAREHOUSE_ROLE_CONTRIBUTOR,
    Membership,
)
from app.models.smtp_setting import SMTPSetting
from app.models.stock_movement import StockMovement
from app.models.user import User
from app.models.warehouse import Warehouse
from app.models.warehouse_invite import WarehouseInvite
from app.schemas.common import MessageResponse
from app.schemas.warehouse import (
    ActivityEventResponse,
    InviteAcceptResponse,
    MemberResponse,
    MemberRoleUpdateRequest,
    WarehouseCreateRequest,
    WarehouseDeleteRequest,
    WarehouseDeleteResponse,
    WarehouseInviteCreateRequest,
    WarehouseInviteResponse,
    WarehouseOverviewMemberResponse,
    WarehouseOverviewResponse,
    WarehouseResponse,
)
from app.services.activity import (
    ACTIVITY_EVENT_GROUPS,
    ActivityEventGroup,
    record_activity,
    resolve_activity_labels,
)
from app.services.box_codes import generate_unique_short_code
from app.services.box_transfer_guard import (
    assert_warehouse_has_no_active_transfer,
    lock_warehouse_for_write,
)
from app.services.security import hash_token
from app.services.smtp_mailer import SMTPConfigurationError, SMTPDeliveryError, send_smtp_message
from app.services.sync_log import append_change_log
from app.services.warehouse_delete import (
    WarehouseDeletionFailedError,
    assert_can_delete_warehouse,
)
from app.services.warehouse_delete import delete_warehouse as delete_warehouse_service
from app.utils.datetime import ensure_utc, utcnow

router = APIRouter(prefix="/warehouses", tags=["warehouses"])
invites_router = APIRouter(prefix="/invites", tags=["warehouses"])
INBOUND_BOX_DEFAULT_NAME = "Entrada de mercancias"
logger = logging.getLogger(__name__)

def _new_qr_token() -> str:
    return secrets.token_urlsafe(24)


@router.get("", response_model=list[WarehouseResponse])
def list_warehouses(
    current_user: User = Depends(get_current_user), db: Session = Depends(get_db)
) -> list[WarehouseResponse]:
    rows = db.execute(
        select(Warehouse, Membership)
        .join(Membership, Membership.warehouse_id == Warehouse.id)
        .where(Membership.user_id == current_user.id)
        .order_by(Warehouse.created_at.desc())
    ).all()
    logger.debug("Listed warehouses user_id=%s count=%s", current_user.id, len(rows))
    return [
        WarehouseResponse(
            id=warehouse.id,
            name=warehouse.name,
            created_by=warehouse.created_by,
            created_at=warehouse.created_at,
            membership_created_at=membership.created_at,
            role=membership.role,
        )
        for warehouse, membership in rows
    ]


@router.get("/overview", response_model=list[WarehouseOverviewResponse])
def list_warehouse_overviews(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[WarehouseOverviewResponse]:
    rows = db.execute(
        select(Warehouse, Membership)
        .join(Membership, Membership.warehouse_id == Warehouse.id)
        .where(Membership.user_id == current_user.id)
        .order_by(Warehouse.created_at.desc())
    ).all()
    if not rows:
        return []

    warehouse_ids = [warehouse.id for warehouse, _membership in rows]

    def grouped_counts(statement) -> dict[str, int]:
        return {warehouse_id: int(value or 0) for warehouse_id, value in db.execute(statement)}

    item_counts = grouped_counts(
        select(Item.warehouse_id, func.count(Item.id))
        .where(Item.warehouse_id.in_(warehouse_ids), Item.deleted_at.is_(None))
        .group_by(Item.warehouse_id)
    )
    box_counts = grouped_counts(
        select(Box.warehouse_id, func.count(Box.id))
        .where(Box.warehouse_id.in_(warehouse_ids), Box.deleted_at.is_(None))
        .group_by(Box.warehouse_id)
    )
    stock_counts = grouped_counts(
        select(StockMovement.warehouse_id, func.coalesce(func.sum(StockMovement.delta), 0))
        .join(Item, Item.id == StockMovement.item_id)
        .where(
            StockMovement.warehouse_id.in_(warehouse_ids),
            Item.deleted_at.is_(None),
        )
        .group_by(StockMovement.warehouse_id)
    )
    batch_counts = grouped_counts(
        select(IntakeBatch.warehouse_id, func.count(IntakeBatch.id))
        .where(
            IntakeBatch.warehouse_id.in_(warehouse_ids),
            IntakeBatch.status != "committed",
        )
        .group_by(IntakeBatch.warehouse_id)
    )
    member_rows = db.execute(
        select(Membership, User)
        .join(User, User.id == Membership.user_id)
        .where(Membership.warehouse_id.in_(warehouse_ids))
        .order_by(Membership.created_at.asc())
    ).all()
    members_by_warehouse: dict[str, list[tuple[Membership, User]]] = {
        warehouse_id: [] for warehouse_id in warehouse_ids
    }
    for member, user in member_rows:
        members_by_warehouse[member.warehouse_id].append((member, user))

    overviews: list[WarehouseOverviewResponse] = []
    for warehouse, membership in rows:
        can_view_email = membership.role == WAREHOUSE_ROLE_ADMINISTRATOR
        members = [
            WarehouseOverviewMemberResponse(
                user_id=member.user_id,
                display_name=user.display_name,
                email=user.email if can_view_email else None,
                role=member.role,
            )
            for member, user in members_by_warehouse[warehouse.id]
        ]
        overviews.append(
            WarehouseOverviewResponse(
                id=warehouse.id,
                name=warehouse.name,
                created_by=warehouse.created_by,
                created_at=warehouse.created_at,
                membership_created_at=membership.created_at,
                role=membership.role,
                active_item_count=item_counts.get(warehouse.id, 0),
                stock_unit_count=stock_counts.get(warehouse.id, 0),
                active_box_count=box_counts.get(warehouse.id, 0),
                open_batch_count=batch_counts.get(warehouse.id, 0),
                member_count=len(members),
                members=members,
            )
        )
    return overviews


@router.post("", response_model=WarehouseResponse, status_code=status.HTTP_201_CREATED)
def create_warehouse(
    payload: WarehouseCreateRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WarehouseResponse:
    logger.debug("Create warehouse requested user_id=%s name=%s", current_user.id, payload.name)
    locked_user = db.scalar(
        select(User).where(User.id == current_user.id).with_for_update()
    )
    if locked_user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="User not found")
    memberships = db.scalars(
        select(Membership).where(Membership.user_id == current_user.id)
    ).all()
    if memberships and not any(
        membership.role == WAREHOUSE_ROLE_ADMINISTRATOR for membership in memberships
    ):
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Administrator role required to create another warehouse",
        )
    is_first_warehouse = not memberships
    warehouse = Warehouse(name=payload.name.strip(), created_by=current_user.id)
    db.add(warehouse)
    db.flush()

    membership = Membership(
        user_id=current_user.id,
        warehouse_id=warehouse.id,
        role=WAREHOUSE_ROLE_ADMINISTRATOR,
    )
    db.add(membership)
    db.flush()
    if is_first_warehouse:
        locked_user.default_warehouse_id = warehouse.id
    inbound_box = Box(
        warehouse_id=warehouse.id,
        parent_box_id=None,
        name=INBOUND_BOX_DEFAULT_NAME,
        description="Caja de entrada para mercancias pendientes de ubicar",
        qr_token=_new_qr_token(),
        short_code=generate_unique_short_code(db),
        is_inbound=True,
    )
    db.add(inbound_box)
    db.flush()
    record_activity(
        db,
        warehouse_id=warehouse.id,
        actor_user_id=current_user.id,
        event_type="warehouse.created",
        entity_type="warehouse",
        entity_id=warehouse.id,
        metadata={"name": warehouse.name},
    )
    record_activity(
        db,
        warehouse_id=warehouse.id,
        actor_user_id=current_user.id,
        event_type="box.created",
        entity_type="box",
        entity_id=inbound_box.id,
        metadata={"name": inbound_box.name, "is_inbound": True},
    )
    append_change_log(
        db,
        warehouse_id=warehouse.id,
        entity_type="box",
        entity_id=inbound_box.id,
        action="create",
        entity_version=inbound_box.version,
        payload={
            "name": inbound_box.name,
            "parent_box_id": inbound_box.parent_box_id,
            "is_inbound": True,
        },
    )
    db.commit()
    db.refresh(warehouse)
    logger.info("Warehouse created warehouse_id=%s created_by=%s", warehouse.id, current_user.id)
    return WarehouseResponse(
        id=warehouse.id,
        name=warehouse.name,
        created_by=warehouse.created_by,
        created_at=warehouse.created_at,
        membership_created_at=membership.created_at,
        role=WAREHOUSE_ROLE_ADMINISTRATOR,
    )


@router.delete("/{warehouse_id}", response_model=WarehouseDeleteResponse)
def delete_warehouse_endpoint(
    warehouse_id: str,
    payload: WarehouseDeleteRequest,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WarehouseDeleteResponse:
    assert_warehouse_has_no_active_transfer(db, warehouse_id)
    logger.debug(
        "Delete warehouse requested warehouse_id=%s user_id=%s",
        warehouse_id,
        current_user.id,
    )
    warehouse = assert_can_delete_warehouse(
        db,
        warehouse_id,
        current_user.id,
        payload.confirm_name,
    )
    try:
        delete_warehouse_service(db, warehouse, current_user.id)
    except WarehouseDeletionFailedError:
        raise HTTPException(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            detail="Warehouse deletion failed",
        ) from None
    return WarehouseDeleteResponse()


@router.get("/{warehouse_id}", response_model=WarehouseResponse)
def get_warehouse(
    warehouse_id: str,
    membership: Membership = Depends(require_warehouse_membership),
    db: Session = Depends(get_db),
) -> WarehouseResponse:
    warehouse = db.scalar(select(Warehouse).where(Warehouse.id == warehouse_id))
    if warehouse is None:
        logger.error("Warehouse not found warehouse_id=%s", warehouse_id)
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Warehouse not found")
    logger.debug("Warehouse details requested warehouse_id=%s", warehouse_id)
    return WarehouseResponse(
        id=warehouse.id,
        name=warehouse.name,
        created_by=warehouse.created_by,
        created_at=warehouse.created_at,
        membership_created_at=membership.created_at,
        role=membership.role,
    )


@router.get("/{warehouse_id}/members", response_model=list[MemberResponse])
def get_members(
    warehouse_id: str,
    _membership: Membership = Depends(require_warehouse_administrator),
    db: Session = Depends(get_db),
) -> list[MemberResponse]:
    members = db.execute(
        select(Membership, User)
        .join(User, User.id == Membership.user_id)
        .where(Membership.warehouse_id == warehouse_id)
        .order_by(Membership.created_at.asc())
    ).all()
    logger.debug("Warehouse members listed warehouse_id=%s count=%s", warehouse_id, len(members))
    return [
        MemberResponse(
            user_id=membership.user_id,
            warehouse_id=membership.warehouse_id,
            email=user.email,
            display_name=user.display_name,
            role=membership.role,
            created_at=membership.created_at,
        )
        for membership, user in members
    ]


@router.patch("/{warehouse_id}/members/{user_id}", response_model=MemberResponse)
def update_member_role(
    warehouse_id: str,
    user_id: str,
    payload: MemberRoleUpdateRequest,
    _membership: Membership = Depends(require_warehouse_administrator),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MemberResponse:
    lock_warehouse_for_write(db, warehouse_id)
    memberships = db.scalars(
        select(Membership)
        .where(Membership.warehouse_id == warehouse_id)
        .with_for_update()
    ).all()
    target = next((membership for membership in memberships if membership.user_id == user_id), None)
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")

    if (
        target.role == WAREHOUSE_ROLE_ADMINISTRATOR
        and payload.role == WAREHOUSE_ROLE_CONTRIBUTOR
        and sum(
            membership.role == WAREHOUSE_ROLE_ADMINISTRATOR
            for membership in memberships
        ) <= 1
    ):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Warehouse must keep at least one administrator",
        )

    previous_role = target.role
    target.role = payload.role
    if previous_role != target.role:
        record_activity(
            db,
            warehouse_id=warehouse_id,
            actor_user_id=current_user.id,
            event_type="member.role_changed",
            entity_type="membership",
            entity_id=user_id,
            metadata={
                "user_id": user_id,
                "previous_role": previous_role,
                "role": target.role,
            },
        )
    user = db.scalar(select(User).where(User.id == user_id))
    if user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")
    db.commit()
    db.refresh(target)
    return MemberResponse(
        user_id=target.user_id,
        warehouse_id=target.warehouse_id,
        email=user.email,
        display_name=user.display_name,
        role=target.role,
        created_at=target.created_at,
    )


@router.delete("/{warehouse_id}/members/{user_id}", response_model=MessageResponse)
def remove_member(
    warehouse_id: str,
    user_id: str,
    _membership: Membership = Depends(require_warehouse_administrator),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> MessageResponse:
    lock_warehouse_for_write(db, warehouse_id)
    if user_id == current_user.id:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Administrators cannot remove themselves",
        )

    target = db.scalar(
        select(Membership)
        .where(
            Membership.warehouse_id == warehouse_id,
            Membership.user_id == user_id,
        )
        .with_for_update()
    )
    if target is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")

    target_user = db.scalar(select(User).where(User.id == user_id).with_for_update())
    if target_user is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Member not found")

    previous_role = target.role
    if target_user.default_warehouse_id == warehouse_id:
        target_user.default_warehouse_id = None
    record_activity(
        db,
        warehouse_id=warehouse_id,
        actor_user_id=current_user.id,
        event_type="member.removed",
        entity_type="membership",
        entity_id=user_id,
        metadata={"user_id": user_id, "role": previous_role},
    )
    db.delete(target)
    db.commit()
    logger.info(
        "Warehouse member removed warehouse_id=%s target_user_id=%s actor_user_id=%s role=%s",
        warehouse_id,
        user_id,
        current_user.id,
        previous_role,
    )
    return MessageResponse(message="Member removed")


@router.post("/{warehouse_id}/invites", response_model=WarehouseInviteResponse, status_code=status.HTTP_201_CREATED)
def create_invite(
    warehouse_id: str,
    payload: WarehouseInviteCreateRequest,
    _membership: Membership = Depends(require_warehouse_administrator),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> WarehouseInviteResponse:
    logger.debug(
        "Create invite requested warehouse_id=%s requested_by=%s email=%s",
        warehouse_id,
        current_user.id,
        payload.email.lower().strip() if payload.email else None,
    )
    warehouse = db.scalar(select(Warehouse).where(Warehouse.id == warehouse_id))
    if warehouse is None:
        logger.error("Create invite failed: warehouse not found warehouse_id=%s", warehouse_id)
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Warehouse not found")

    invite_token = secrets.token_urlsafe(32)
    invite = WarehouseInvite(
        warehouse_id=warehouse_id,
        invited_by=current_user.id,
        invitee_email=payload.email.lower().strip() if payload.email else None,
        token_hash=hash_token(invite_token),
        expires_at=utcnow() + timedelta(hours=payload.expires_in_hours),
        role=payload.role,
    )
    db.add(invite)
    record_activity(
        db,
        warehouse_id=warehouse_id,
        actor_user_id=current_user.id,
        event_type="invite.created",
        entity_type="invite",
        entity_id=invite.id,
        metadata={"email": invite.invitee_email, "role": invite.role},
    )
    db.commit()

    invite_url = f"{settings.frontend_url.rstrip('/')}/invites/{invite_token}"
    email_delivery_status = "not_requested"
    email_delivery_message = "Invitación creada sin envío de correo."
    if invite.invitee_email:
        smtp_setting = db.scalar(select(SMTPSetting).where(SMTPSetting.warehouse_id == warehouse_id))
        if smtp_setting is None:
            email_delivery_status = "not_configured"
            email_delivery_message = "Invitación creada; SMTP no está configurado."
        else:
            try:
                send_smtp_message(
                    smtp_setting,
                    to_email=invite.invitee_email,
                    subject=f"Invitación a {warehouse.name} en My Warehouse",
                    body=(
                        f"Te han invitado a unirte al garaje {warehouse.name}.\n\n"
                        f"Acepta la invitación desde este enlace:\n{invite_url}\n\n"
                        "Si no esperabas esta invitación, puedes ignorar este mensaje."
                    ),
                )
                email_delivery_status = "sent"
                email_delivery_message = "Invitación enviada por correo."
            except SMTPConfigurationError:
                email_delivery_status = "failed"
                email_delivery_message = "Invitación creada, pero la configuración SMTP no es válida."
                logger.warning(
                    "Invite email failed due to invalid SMTP configuration warehouse_id=%s invite_id=%s",
                    warehouse_id,
                    invite.id,
                )
            except SMTPDeliveryError as exc:
                email_delivery_status = "failed"
                email_delivery_message = "Invitación creada, pero no se pudo enviar el correo."
                logger.warning(
                    "Invite email delivery failed warehouse_id=%s invite_id=%s failure=%s",
                    warehouse_id,
                    invite.id,
                    exc.code,
                )

    logger.info("Invite created warehouse_id=%s invite_id=%s", warehouse_id, invite.id)
    return WarehouseInviteResponse(
        warehouse_id=warehouse_id,
        invite_token=invite_token,
        invite_url=invite_url,
        expires_at=invite.expires_at,
        role=invite.role,
        email_delivery_status=email_delivery_status,
        email_delivery_message=email_delivery_message,
    )


@invites_router.post("/{token}/accept", response_model=InviteAcceptResponse)
def accept_invite(
    token: str,
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> InviteAcceptResponse:
    logger.debug("Accept invite requested user_id=%s", current_user.id)
    token_hash_value = hash_token(token)
    invite = db.scalar(select(WarehouseInvite).where(WarehouseInvite.token_hash == token_hash_value))
    if invite is None:
        logger.error("Accept invite failed: invite token not found")
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Invite not found")

    lock_warehouse_for_write(db, invite.warehouse_id)

    if invite.accepted_at is not None or ensure_utc(invite.expires_at) < utcnow():
        logger.error("Accept invite failed: invite already used or expired invite_id=%s", invite.id)
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invite expired or already used")

    if invite.invitee_email and invite.invitee_email.lower() != current_user.email.lower():
        logger.error(
            "Accept invite failed: email mismatch invite_id=%s expected=%s current=%s",
            invite.id,
            invite.invitee_email,
            current_user.email,
        )
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Invite does not belong to this email")

    existing = db.scalar(
        select(Membership).where(
            Membership.user_id == current_user.id,
            Membership.warehouse_id == invite.warehouse_id,
        )
    )
    if existing is None:
        db.add(
            Membership(
                user_id=current_user.id,
                warehouse_id=invite.warehouse_id,
                role=invite.role,
            )
        )

    invite.accepted_at = utcnow()
    record_activity(
        db,
        warehouse_id=invite.warehouse_id,
        actor_user_id=current_user.id,
        event_type="invite.accepted",
        entity_type="invite",
        entity_id=invite.id,
        metadata={"invitee_email": current_user.email, "role": invite.role},
    )
    db.commit()
    logger.info(
        "Invite accepted invite_id=%s warehouse_id=%s user_id=%s",
        invite.id,
        invite.warehouse_id,
        current_user.id,
    )
    return InviteAcceptResponse(message="Invite accepted", warehouse_id=invite.warehouse_id)


@router.get("/{warehouse_id}/activity", response_model=list[ActivityEventResponse])
def get_activity(
    warehouse_id: str,
    limit: int = 50,
    event_group: ActivityEventGroup | None = None,
    actor_user_id: str | None = None,
    entity_id: str | None = None,
    before: str | None = None,
    _membership: Membership = Depends(require_warehouse_membership),
    db: Session = Depends(get_db),
) -> list[ActivityEventResponse]:
    safe_limit = max(1, min(limit, 200))
    query = select(ActivityEvent).where(ActivityEvent.warehouse_id == warehouse_id)
    if event_group is not None:
        query = query.where(ActivityEvent.event_type.in_(ACTIVITY_EVENT_GROUPS[event_group]))
    if actor_user_id:
        query = query.where(ActivityEvent.actor_user_id == actor_user_id)
    if entity_id:
        query = query.where(ActivityEvent.entity_id == entity_id)
    if before:
        # The cursor is the last event shown; compare against its stored values so the
        # (created_at, id) ordering is total and pages have no duplicates or gaps.
        anchor = db.execute(
            select(ActivityEvent.created_at, ActivityEvent.id).where(
                ActivityEvent.id == before,
                ActivityEvent.warehouse_id == warehouse_id,
            )
        ).first()
        if anchor is None:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="Invalid activity cursor")
        anchor_created = (
            select(ActivityEvent.created_at).where(ActivityEvent.id == before).scalar_subquery()
        )
        query = query.where(
            or_(
                ActivityEvent.created_at < anchor_created,
                and_(ActivityEvent.created_at == anchor_created, ActivityEvent.id < before),
            )
        )
    events = db.scalars(
        query.order_by(ActivityEvent.created_at.desc(), ActivityEvent.id.desc()).limit(safe_limit)
    ).all()
    # Members' emails are reserved to administrators, as in the overview and the member list.
    actor_labels, entity_labels = resolve_activity_labels(
        db,
        events,
        warehouse_id,
        include_emails=_membership.role == WAREHOUSE_ROLE_ADMINISTRATOR,
    )
    logger.debug(
        "Warehouse activity listed warehouse_id=%s requested_limit=%s resolved_limit=%s count=%s "
        "event_group=%s actor_filter=%s entity_filter=%s paged=%s",
        warehouse_id,
        limit,
        safe_limit,
        len(events),
        event_group.value if event_group else None,
        bool(actor_user_id),
        bool(entity_id),
        bool(before),
    )
    return [
        ActivityEventResponse(
            id=event.id,
            warehouse_id=event.warehouse_id,
            actor_user_id=event.actor_user_id,
            event_type=event.event_type,
            entity_type=event.entity_type,
            entity_id=event.entity_id,
            metadata=event.metadata_json or {},
            created_at=event.created_at,
            actor_display_name=actor_labels.get(event.actor_user_id),
            entity_label=entity_labels.get(event.id),
        )
        for event in events
    ]
