from collections import defaultdict

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.box import Box
from app.models.item import Item
from app.models.reorganization import ReorganizationPlan, ReorganizationStep
from app.schemas.reorganization import (
    ReorganizationBoxSummary,
    ReorganizationGroupResponse,
    ReorganizationItemSummary,
    ReorganizationPlanResponse,
    ReorganizationProgress,
    ReorganizationStepResponse,
    ReorganizationSummary,
)


def get_valid_destination(
    db: Session,
    *,
    warehouse_id: str,
    destination_box_id: str,
    current_box_id: str | None,
) -> Box:
    destination = db.scalar(
        select(Box).where(
            Box.id == destination_box_id,
            Box.warehouse_id == warehouse_id,
        ).with_for_update()
    )
    if destination is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Destination box not found")
    if destination.deleted_at is not None:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="La caja de destino se eliminó. Elige otra caja normal activa.",
        )
    if destination.kind != "normal" or destination.is_inbound:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El destino debe ser una caja normal activa distinta de Entrada de mercancías.",
        )
    if destination.id == current_box_id:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="El destino debe ser distinto de la caja actual del artículo.",
        )
    return destination


def _box_path(boxes_by_id: dict[str, Box], box_id: str) -> tuple[list[str], list[str]]:
    names: list[str] = []
    ids: list[str] = []
    cursor: str | None = box_id
    visited: set[str] = set()
    while cursor and cursor not in visited and len(visited) < 128:
        visited.add(cursor)
        box = boxes_by_id.get(cursor)
        if box is None:
            break
        names.append(box.name)
        ids.append(box.id)
        cursor = box.parent_box_id
    names.reverse()
    ids.reverse()
    return names, ids


def _box_summary(box: Box | None, boxes_by_id: dict[str, Box], fallback_id: str) -> ReorganizationBoxSummary:
    if box is None:
        return ReorganizationBoxSummary(
            id=fallback_id,
            name="Caja eliminada",
            short_code="",
            kind="normal",
            is_inbound=False,
            deleted_at=None,
            path=["Caja eliminada"],
            path_ids=[fallback_id],
        )
    path, path_ids = _box_path(boxes_by_id, box.id)
    return ReorganizationBoxSummary(
        id=box.id,
        name=box.name,
        short_code=box.short_code,
        kind=box.kind,
        is_inbound=box.is_inbound,
        deleted_at=box.deleted_at,
        path=path,
        path_ids=path_ids,
    )


def _step_response(
    step: ReorganizationStep,
    *,
    item: Item | None,
    boxes_by_id: dict[str, Box],
) -> ReorganizationStepResponse:
    source_box = boxes_by_id.get(step.source_box_id)
    destination_box = boxes_by_id.get(step.destination_box_id)
    current_box = boxes_by_id.get(item.box_id) if item is not None else None
    return ReorganizationStepResponse(
        id=step.id,
        item_id=step.item_id,
        source_box_id=step.source_box_id,
        destination_box_id=step.destination_box_id,
        item_version=step.item_version,
        status=step.status,
        confirmation_id=step.confirmation_id,
        group_seq=step.group_seq,
        undo_id=step.undo_id,
        conflict_reason=step.conflict_reason,
        item=(
            ReorganizationItemSummary(
                id=item.id,
                name=item.name,
                photo_url=item.photo_url,
                version=item.version,
                box_id=item.box_id,
                deleted_at=item.deleted_at,
            )
            if item is not None
            else None
        ),
        source_box=_box_summary(source_box, boxes_by_id, step.source_box_id),
        destination_box=_box_summary(destination_box, boxes_by_id, step.destination_box_id),
        current_box=(
            _box_summary(current_box, boxes_by_id, item.box_id) if item is not None else None
        ),
        current_version=item.version if item is not None else None,
    )


def _active_groups(
    steps: list[ReorganizationStepResponse],
) -> list[ReorganizationGroupResponse]:
    by_pair: dict[tuple[str, str], list[ReorganizationStepResponse]] = defaultdict(list)
    for step in steps:
        if step.status in ("pending", "conflict"):
            by_pair[(step.source_box_id, step.destination_box_id)].append(step)

    grouped = []
    for (source_id, destination_id), group_steps in by_pair.items():
        first = group_steps[0]
        grouped.append(
            ReorganizationGroupResponse(
                id=f"{source_id}:{destination_id}",
                sequence=0,
                source_box=first.source_box,  # type: ignore[arg-type]
                destination_box=first.destination_box,  # type: ignore[arg-type]
                steps=group_steps,
                requires_staging=False,
            )
        )
    return order_reorganization_groups(grouped)


def _group_key(group: ReorganizationGroupResponse) -> tuple:
    return (
        tuple(group.source_box.path),
        tuple(group.destination_box.path),
        group.source_box.id,
        group.destination_box.id,
    )


def order_reorganization_groups(
    groups: list[ReorganizationGroupResponse],
) -> list[ReorganizationGroupResponse]:
    """Order source/destination groups in stable chains and flag cycles for staging."""
    remaining = sorted(groups, key=_group_key)
    ordered: list[ReorganizationGroupResponse] = []
    staging_group_ids: set[str] = set()

    while remaining:
        current = remaining.pop(0)
        chain = [current]
        visited_boxes = {current.source_box.id: 0, current.destination_box.id: 1}
        while True:
            candidates = [
                candidate
                for candidate in remaining
                if candidate.source_box.id == chain[-1].destination_box.id
            ]
            if not candidates:
                break
            next_group = min(candidates, key=_group_key)
            remaining.remove(next_group)
            destination_position = visited_boxes.get(next_group.destination_box.id)
            if destination_position is not None:
                staging_group_ids.update(group.id for group in chain[destination_position:])
                staging_group_ids.add(next_group.id)
            visited_boxes.setdefault(next_group.source_box.id, len(chain))
            visited_boxes.setdefault(next_group.destination_box.id, len(chain) + 1)
            chain.append(next_group)
        ordered.extend(chain)

    return [
        group.model_copy(
            update={
                "sequence": sequence,
                "requires_staging": group.id in staging_group_ids,
            }
        )
        for sequence, group in enumerate(ordered, 1)
    ]


def serialize_plan(db: Session, plan: ReorganizationPlan) -> ReorganizationPlanResponse:
    boxes_by_id = {
        box.id: box
        for box in db.scalars(select(Box).where(Box.warehouse_id == plan.warehouse_id)).all()
    }
    steps = db.scalars(
        select(ReorganizationStep)
        .where(ReorganizationStep.plan_id == plan.id)
        .order_by(ReorganizationStep.created_at, ReorganizationStep.id)
    ).all()
    item_ids = {step.item_id for step in steps}
    items_by_id = {
        item.id: item
        for item in db.scalars(
            select(Item).where(
                Item.warehouse_id == plan.warehouse_id,
                Item.id.in_(item_ids),
            )
        ).all()
    } if item_ids else {}
    step_responses = [
        _step_response(step, item=items_by_id.get(step.item_id), boxes_by_id=boxes_by_id)
        for step in steps
    ]
    steps_by_id = {step.id: step for step in step_responses}
    groups = _active_groups(step_responses)
    total = len(step_responses)
    moved = sum(step.status == "done" for step in step_responses)
    omitted = sum(step.status in ("skipped", "resolved") for step in step_responses)
    excluded = sum(step.status == "excluded" for step in step_responses)
    remaining = sum(step.status in ("pending", "conflict") for step in step_responses)
    conflicts = sum(step.status == "conflict" for step in step_responses)
    last_done_seq = max((step.group_seq or 0 for step in steps if step.status == "done"), default=0)
    can_undo = plan.status == "active" and last_done_seq > 0
    return ReorganizationPlanResponse(
        id=plan.id,
        warehouse_id=plan.warehouse_id,
        request_id=plan.request_id,
        status=plan.status,
        source_box=_box_summary(
            boxes_by_id.get(plan.source_box_id), boxes_by_id, plan.source_box_id
        ),
        destination_box=_box_summary(
            boxes_by_id.get(plan.destination_box_id), boxes_by_id, plan.destination_box_id
        ),
        version=plan.version,
        created_by=plan.created_by,
        closed_by=plan.closed_by,
        created_at=plan.created_at,
        updated_at=plan.updated_at,
        groups=groups,
        steps=[steps_by_id[step.id] for step in step_responses],
        progress=ReorganizationProgress(
            total_steps=total,
            completed_steps=moved + omitted + excluded,
            remaining_steps=remaining,
            percent=round(((total - remaining) / total) * 100) if total else 100,
        ),
        summary=ReorganizationSummary(
            total_steps=total,
            moved_items=moved,
            omitted_items=omitted,
            excluded_items=excluded,
            pending_items=remaining,
            conflict_items=conflicts,
        ),
        can_undo=can_undo,
    )
