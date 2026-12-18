from collections.abc import Sequence
from enum import Enum

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.activity_event import ActivityEvent
from app.models.box import Box
from app.models.intake_batch import IntakeBatch
from app.models.item import Item
from app.models.user import User
from app.models.warehouse import Warehouse
from app.models.warehouse_invite import WarehouseInvite


def record_activity(
    db: Session,
    *,
    warehouse_id: str,
    actor_user_id: str,
    event_type: str,
    entity_type: str | None = None,
    entity_id: str | None = None,
    metadata: dict | None = None,
) -> None:
    db.add(
        ActivityEvent(
            warehouse_id=warehouse_id,
            actor_user_id=actor_user_id,
            event_type=event_type,
            entity_type=entity_type,
            entity_id=entity_id,
            metadata_json=metadata or {},
        )
    )


class ActivityEventGroup(str, Enum):
    stock = "stock"
    create = "create"
    move = "move"
    edit = "edit"
    trash = "trash"
    batch = "batch"
    admin = "admin"


# Each filter group is a fixed set of event types, so the server can filter before paginating.
ACTIVITY_EVENT_GROUPS: dict[ActivityEventGroup, tuple[str, ...]] = {
    ActivityEventGroup.stock: ("stock.adjusted",),
    ActivityEventGroup.create: ("item.created", "box.created"),
    ActivityEventGroup.move: ("item.moved", "items.batch.move"),
    ActivityEventGroup.edit: (
        "item.updated",
        "items.batch.favorite",
        "items.batch.unfavorite",
        "llm.reprocess.item",
    ),
    ActivityEventGroup.trash: (
        "item.deleted",
        "item.restored",
        "item.purged",
        "box.deleted",
        "box.restored",
        "items.batch.delete",
    ),
    ActivityEventGroup.batch: ("intake.batch.committed",),
    ActivityEventGroup.admin: (
        "warehouse.created",
        "settings.smtp.updated",
        "settings.llm.updated",
        "settings.medication_expiry.updated",
        "member.role_changed",
        "member.removed",
        "invite.created",
        "invite.accepted",
    ),
}

UNNAMED_BATCH_LABEL = "Lote sin nombre"


def user_label(user: User, include_email: bool = True) -> str | None:
    """The display name, or the email only for callers allowed to see members' emails."""
    name = (user.display_name or "").strip()
    if name:
        return name
    return user.email if include_email else None


def resolve_activity_labels(
    db: Session,
    events: Sequence[ActivityEvent],
    warehouse_id: str,
    include_emails: bool = False,
) -> tuple[dict[str, str], dict[str, str]]:
    """Names for the actors and entities of one page, with one batched query per kind.

    Items and boxes are read including soft-deleted rows, so an event keeps its name after the
    element goes to the trash. Every lookup is scoped to the warehouse. Emails (people without a
    display name, invitees) are only used when `include_emails` is set, as for administrators.
    Returns (actor labels by user id, entity labels by event id).
    """
    ids_by_type: dict[str, set[str]] = {}
    for event in events:
        if event.entity_id and event.entity_type:
            ids_by_type.setdefault(event.entity_type, set()).add(event.entity_id)

    user_ids = {event.actor_user_id for event in events} | ids_by_type.get("membership", set())
    users: dict[str, str] = {}
    if user_ids:
        for user in db.scalars(select(User).where(User.id.in_(user_ids))):
            label = user_label(user, include_emails)
            if label:
                users[user.id] = label

    names: dict[tuple[str, str], str] = {}

    def load(entity_type: str, model, label) -> None:
        ids = ids_by_type.get(entity_type)
        if not ids:
            return
        query = select(model).where(model.id.in_(ids), model.warehouse_id == warehouse_id)
        for row in db.scalars(query):
            value = label(row)
            if value:
                names[(entity_type, row.id)] = value

    load("item", Item, lambda row: row.name)
    load("box", Box, lambda row: row.name)
    load("intake_batch", IntakeBatch, lambda row: (row.name or "").strip() or UNNAMED_BATCH_LABEL)
    if include_emails:
        load("invite", WarehouseInvite, lambda row: row.invitee_email)
    # Warehouse-level events (the warehouse and its settings) all point at this warehouse.
    if any(
        ids_by_type.get(kind)
        for kind in ("warehouse", "smtp_setting", "llm_setting", "medication_expiry_setting")
    ):
        warehouse = db.get(Warehouse, warehouse_id)
        if warehouse is not None:
            for kind in ("warehouse", "smtp_setting", "llm_setting", "medication_expiry_setting"):
                if warehouse_id in ids_by_type.get(kind, set()):
                    names[(kind, warehouse_id)] = warehouse.name
    for user_id in ids_by_type.get("membership", set()):
        if user_id in users:
            names[("membership", user_id)] = users[user_id]

    entity_labels: dict[str, str] = {}
    for event in events:
        label = names.get((event.entity_type or "", event.entity_id or ""))
        if label is None:
            fallback = (event.metadata_json or {}).get("name")
            label = fallback if isinstance(fallback, str) and fallback.strip() else None
        if label is not None:
            entity_labels[event.id] = label

    return {user_id: users[user_id] for user_id in {event.actor_user_id for event in events} if user_id in users}, entity_labels
