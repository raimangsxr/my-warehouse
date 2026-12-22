import hashlib
import secrets

from fastapi import APIRouter, Depends, HTTPException, Response, status
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_warehouse_administrator
from app.db.session import get_db
from app.models.box import Box
from app.models.item import Item
from app.models.medication_box import MedicationBox
from app.models.reorganization import ReorganizationPlan, ReorganizationStep
from app.models.user import User
from app.schemas.reorganization import (
    ReorganizationConfirmationRequest,
    ReorganizationConfirmationResponse,
    ReorganizationConfirmationStatusResponse,
    ReorganizationDivisionRequest,
    ReorganizationPlanResponse,
    ReorganizationStepUpdateRequest,
    ReorganizationSuggestionItemResponse,
    ReorganizationSuggestionPlanRequest,
    ReorganizationSuggestionResponse,
    ReorganizationSuggestionsResponse,
    ReorganizationUndoRequest,
    ReorganizationUndoResponse,
)
from app.services.activity import record_activity
from app.services.box_codes import generate_unique_short_code
from app.services.box_transfer_guard import assert_transfer_write_allowed, lock_warehouse_for_write
from app.services.item_movement import move_item
from app.services.reorganization import _box_summary, get_valid_destination, serialize_plan
from app.services.reorganization_suggestions import (
    build_affinity_suggestions,
    load_task_vocabulary,
    select_suggestion_destinations,
)
from app.services.sync_log import append_change_log

router = APIRouter(prefix="/warehouses/{warehouse_id}/reorganization", tags=["reorganization"])


def _get_plan(db: Session, warehouse_id: str, plan_id: str, *, for_update: bool = False) -> ReorganizationPlan:
    query = select(ReorganizationPlan).where(
        ReorganizationPlan.id == plan_id,
        ReorganizationPlan.warehouse_id == warehouse_id,
    )
    if for_update:
        query = query.with_for_update()
    plan = db.scalar(query)
    if plan is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reorganization plan not found")
    return plan


@router.get("/active", response_model=ReorganizationPlanResponse | None)
def get_active_plan(
    warehouse_id: str,
    _membership=Depends(require_warehouse_administrator),
    db: Session = Depends(get_db),
) -> ReorganizationPlanResponse | None:
    plan = db.scalar(
        select(ReorganizationPlan).where(
            ReorganizationPlan.warehouse_id == warehouse_id,
            ReorganizationPlan.status == "active",
        )
    )
    return serialize_plan(db, plan) if plan is not None else None


@router.get("/suggestions", response_model=ReorganizationSuggestionsResponse)
def get_suggestions(
    warehouse_id: str,
    response: Response,
    _membership=Depends(require_warehouse_administrator),
    db: Session = Depends(get_db),
) -> ReorganizationSuggestionsResponse:
    response.headers["Cache-Control"] = "private, no-store"
    _vocabulary, _boxes_by_id, _items_by_id, _groups, payload = _get_suggestion_context(
        db, warehouse_id
    )
    return payload


def _get_suggestion_context(db: Session, warehouse_id: str):
    vocabulary = load_task_vocabulary()
    boxes_by_id = {
        box.id: box
        for box in db.scalars(select(Box).where(Box.warehouse_id == warehouse_id)).all()
    }
    item_rows = db.execute(
        select(Item, Box)
        .join(Box, Box.id == Item.box_id)
        .where(
            Item.warehouse_id == warehouse_id,
            Item.deleted_at.is_(None),
            Box.warehouse_id == warehouse_id,
            Box.deleted_at.is_(None),
            Box.kind == "normal",
        )
        .order_by(Item.id)
    ).all()
    if not item_rows:
        return (
            vocabulary,
            boxes_by_id,
            {},
            [],
            ReorganizationSuggestionsResponse(
                suggestions=[], vocabulary_version=vocabulary.version
            ),
        )

    medication_item_ids = set(
        db.scalars(
            select(MedicationBox.item_id).where(
                MedicationBox.warehouse_id == warehouse_id,
                MedicationBox.removed_at.is_(None),
            )
        ).all()
    )
    items = [item for item, _box in item_rows if item.id not in medication_item_ids]
    item_by_id = {item.id: item for item in items}
    box_locations = {
        box.id: box.physical_location for _item, box in item_rows if box.id in boxes_by_id
    }
    groups = build_affinity_suggestions(items, box_locations, limit=None)
    suggestions = select_suggestion_destinations(
        groups, item_by_id, boxes_by_id, limit=10
    )
    payload = _serialize_suggestions(
        vocabulary.version, suggestions, item_by_id, boxes_by_id
    )
    return vocabulary, boxes_by_id, item_by_id, suggestions, payload


def _serialize_suggestions(vocabulary_version, suggestions, item_by_id, boxes_by_id):
    serialized: list[ReorganizationSuggestionResponse] = []
    for suggestion in suggestions:
        destination = boxes_by_id.get(suggestion.destination_box_id or "")
        if destination is None:
            continue
        evidence_terms = suggestion.evidence_by_item
        unique_evidence = {
            term for terms in evidence_terms.values() for term in terms
        }
        reasons = sorted(
            _suggestion_reason(term) for term in unique_evidence
        )
        serialized.append(
            ReorganizationSuggestionResponse(
                id=_suggestion_id(vocabulary_version, suggestion.item_ids),
                items=[
                    ReorganizationSuggestionItemResponse(
                        id=item_by_id[item_id].id,
                        name=item_by_id[item_id].name,
                        version=item_by_id[item_id].version,
                        box=_box_summary(
                            boxes_by_id.get(item_by_id[item_id].box_id),
                            boxes_by_id,
                            item_by_id[item_id].box_id,
                        ),
                        evidence_terms=list(evidence_terms.get(item_id, ())),
                    )
                    for item_id in suggestion.item_ids
                ],
                destination_box=_box_summary(destination, boxes_by_id, destination.id),
                reasons=reasons,
                confidence=suggestion.confidence,
                transfers=suggestion.transfers,
                boxes_to_open=suggestion.boxes_to_open,
            )
        )
    return ReorganizationSuggestionsResponse(
        suggestions=serialized, vocabulary_version=vocabulary_version
    )


def _suggestion_id(vocabulary_version: str, item_ids: tuple[str, ...]) -> str:
    stable_key = f"{vocabulary_version}:{':'.join(item_ids)}"
    return hashlib.sha256(stable_key.encode("utf-8")).hexdigest()[:24]


def _suggestion_reason(term: str) -> str:
    if term == "ubicación compartida":
        return "Ubicación común de cajas (señal débil)"
    if term.startswith("tarea:"):
        return f"Tarea relacionada: {term.partition(':')[2]}"
    return f"Término compartido: {term}"


def _raise_suggestion_conflict(
    db: Session, warehouse_id: str, message: str
) -> None:
    _vocabulary, _boxes, _items, _groups, updated = _get_suggestion_context(
        db, warehouse_id
    )
    raise HTTPException(
        status_code=status.HTTP_409_CONFLICT,
        detail={
            "code": "suggestion_changed",
            "message": message,
            "suggestions": updated.model_dump(mode="json"),
        },
    )


@router.post(
    "/plans",
    response_model=ReorganizationPlanResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_suggestion_plan(
    warehouse_id: str,
    payload: ReorganizationSuggestionPlanRequest,
    response: Response,
    _membership=Depends(require_warehouse_administrator),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReorganizationPlanResponse:
    response.headers["Cache-Control"] = "private, no-store"
    lock_warehouse_for_write(db, warehouse_id)
    existing = db.scalar(
        select(ReorganizationPlan).where(
            ReorganizationPlan.warehouse_id == warehouse_id,
            ReorganizationPlan.request_id == payload.request_id,
        )
    )
    if existing is not None:
        return serialize_plan(db, existing)

    active_plan = db.scalar(
        select(ReorganizationPlan)
        .where(
            ReorganizationPlan.warehouse_id == warehouse_id,
            ReorganizationPlan.status == "active",
        )
        .with_for_update()
    )
    if active_plan is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "active_plan_exists",
                "plan_id": active_plan.id,
                "message": "Continúa o cancela la organización activa antes de aceptar otra sugerencia.",
            },
        )

    vocabulary, _boxes_by_id, item_by_id, suggestions, _current_response = (
        _get_suggestion_context(db, warehouse_id)
    )
    suggestion = next(
        (
            candidate
            for candidate in suggestions
            if _suggestion_id(vocabulary.version, candidate.item_ids)
            == payload.suggestion_id
        ),
        None,
    )
    if suggestion is None:
        _raise_suggestion_conflict(
            db, warehouse_id, "La sugerencia cambió. Revisa las sugerencias actualizadas."
        )

    selected_ids = [item.item_id for item in payload.items]
    if len(set(selected_ids)) != len(selected_ids):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="No repitas artículos en la sugerencia aceptada.",
        )
    if not set(selected_ids).issubset(suggestion.item_ids):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selecciona artículos de la sugerencia actual.",
        )
    for selected in payload.items:
        current_item = item_by_id.get(selected.item_id)
        if (
            current_item is None
            or current_item.version != selected.version
            or current_item.box_id != selected.box_id
        ):
            _raise_suggestion_conflict(
                db,
                warehouse_id,
                "Un artículo cambió de caja o versión. Revisa la sugerencia actualizada.",
            )

    source_box_ids = {item_by_id[item_id].box_id for item_id in selected_ids}
    locked_box_ids = source_box_ids | {payload.destination_box_id}
    assert_transfer_write_allowed(
        db,
        warehouse_id=warehouse_id,
        item_ids=selected_ids,
        box_ids=locked_box_ids,
    )
    locked_boxes = list(
        db.scalars(
            select(Box)
            .where(Box.id.in_(locked_box_ids), Box.warehouse_id == warehouse_id)
            .order_by(Box.id)
            .with_for_update()
        ).all()
    )
    locked_boxes_by_id = {box.id: box for box in locked_boxes}
    if any(
        (box := locked_boxes_by_id.get(box_id)) is None
        or box.deleted_at is not None
        or box.kind != "normal"
        for box_id in source_box_ids
    ):
        _raise_suggestion_conflict(
            db, warehouse_id, "Una caja de origen cambió. Revisa la sugerencia actualizada."
        )

    destination_box = get_valid_destination(
        db,
        warehouse_id=warehouse_id,
        destination_box_id=payload.destination_box_id,
        current_box_id=None,
    )
    selected_items = list(
        db.scalars(
            select(Item)
            .where(
                Item.id.in_(selected_ids),
                Item.warehouse_id == warehouse_id,
                Item.deleted_at.is_(None),
            )
            .order_by(Item.id)
            .with_for_update()
        ).all()
    )
    if len(selected_items) != len(selected_ids):
        _raise_suggestion_conflict(
            db, warehouse_id, "Un artículo dejó de estar activo. Revisa las sugerencias actualizadas."
        )
    expected_by_id = {selected.item_id: selected for selected in payload.items}
    if any(
        item.version != expected_by_id[item.id].version
        or item.box_id != expected_by_id[item.id].box_id
        for item in selected_items
    ):
        _raise_suggestion_conflict(
            db,
            warehouse_id,
            "Un artículo cambió de caja o versión. Revisa la sugerencia actualizada.",
        )

    medication_item_ids = set(
        db.scalars(
            select(MedicationBox.item_id).where(
                MedicationBox.item_id.in_(selected_ids),
                MedicationBox.warehouse_id == warehouse_id,
                MedicationBox.removed_at.is_(None),
            )
        ).all()
    )
    if medication_item_ids:
        _raise_suggestion_conflict(
            db, warehouse_id, "Un artículo pertenece a medicamentos. Revisa las sugerencias actualizadas."
        )

    source_box_ids = {item.box_id for item in selected_items}
    source_boxes = list(
        db.scalars(
            select(Box)
            .where(
                Box.id.in_(source_box_ids),
                Box.warehouse_id == warehouse_id,
                Box.deleted_at.is_(None),
                Box.kind == "normal",
            )
            .with_for_update()
        ).all()
    )
    if len(source_boxes) != len(source_box_ids):
        _raise_suggestion_conflict(
            db, warehouse_id, "Una caja de origen cambió. Revisa las sugerencias actualizadas."
        )

    moved_items = [item for item in selected_items if item.box_id != destination_box.id]
    if not moved_items:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Los artículos seleccionados ya están en la caja de destino.",
        )
    plan = ReorganizationPlan(
        warehouse_id=warehouse_id,
        request_id=payload.request_id,
        source_box_id=min(item.box_id for item in moved_items),
        destination_box_id=destination_box.id,
        created_by=current_user.id,
    )
    db.add(plan)
    db.flush()
    db.add_all(
        [
            ReorganizationStep(
                plan_id=plan.id,
                item_id=item.id,
                source_box_id=item.box_id,
                destination_box_id=destination_box.id,
                item_version=item.version,
            )
            for item in moved_items
        ]
    )
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        existing = db.scalar(
            select(ReorganizationPlan).where(
                ReorganizationPlan.warehouse_id == warehouse_id,
                ReorganizationPlan.request_id == payload.request_id,
            )
        )
        if existing is not None:
            return serialize_plan(db, existing)
        active_plan = db.scalar(
            select(ReorganizationPlan).where(
                ReorganizationPlan.warehouse_id == warehouse_id,
                ReorganizationPlan.status == "active",
            )
        )
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail={
                "code": "active_plan_exists",
                "plan_id": active_plan.id if active_plan is not None else None,
                "message": "Continúa o cancela la organización activa antes de aceptar otra sugerencia.",
            },
        ) from exc
    db.refresh(plan)
    return serialize_plan(db, plan)


@router.post("/divisions", response_model=ReorganizationPlanResponse, status_code=status.HTTP_201_CREATED)
def create_division(
    warehouse_id: str,
    payload: ReorganizationDivisionRequest,
    _membership=Depends(require_warehouse_administrator),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReorganizationPlanResponse:
    lock_warehouse_for_write(db, warehouse_id)
    existing = db.scalar(
        select(ReorganizationPlan).where(
            ReorganizationPlan.warehouse_id == warehouse_id,
            ReorganizationPlan.request_id == payload.request_id,
        )
    )
    if existing is not None:
        return serialize_plan(db, existing)

    active_plan = db.scalar(
        select(ReorganizationPlan)
        .where(
            ReorganizationPlan.warehouse_id == warehouse_id,
            ReorganizationPlan.status == "active",
        )
        .with_for_update()
    )
    if active_plan is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ya hay una organización en curso. Continúala o cancélala antes de crear otra.",
        )

    source_box = db.scalar(
        select(Box)
        .where(
            Box.id == payload.source_box_id,
            Box.warehouse_id == warehouse_id,
            Box.deleted_at.is_(None),
        )
        .with_for_update()
    )
    if source_box is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Source box not found")
    if source_box.kind != "normal":
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Solo se pueden dividir cajas normales.",
        )

    name = payload.name.strip()
    if not name:
        raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="El nombre de la caja es obligatorio.")
    item_ids = list(dict.fromkeys(payload.item_ids))
    selected_items: list[Item] = []
    if item_ids:
        selected_items = list(
            db.scalars(
                select(Item)
                .where(
                    Item.id.in_(item_ids),
                    Item.warehouse_id == warehouse_id,
                    Item.deleted_at.is_(None),
                )
                .order_by(Item.id)
                .with_for_update()
            ).all()
        )
        if len(selected_items) != len(item_ids) or any(
            item.box_id != source_box.id for item in selected_items
        ):
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Selecciona únicamente artículos activos directamente en la caja de origen.",
            )
        medication_item_ids = set(
            db.scalars(
                select(MedicationBox.item_id).where(
                    MedicationBox.item_id.in_(item_ids),
                    MedicationBox.warehouse_id == warehouse_id,
                    MedicationBox.removed_at.is_(None),
                )
            ).all()
        )
        if medication_item_ids:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Los artículos de medicamentos no se pueden dividir.",
            )

    assert_transfer_write_allowed(
        db,
        warehouse_id=warehouse_id,
        item_ids=item_ids,
        box_ids=[source_box.id],
    )

    new_box = Box(
        warehouse_id=warehouse_id,
        parent_box_id=source_box.parent_box_id,
        kind="normal",
        name=name,
        description=None,
        physical_location=payload.physical_location,
        qr_token=secrets.token_urlsafe(24),
        short_code=generate_unique_short_code(db),
        is_inbound=False,
    )
    plan = ReorganizationPlan(
        warehouse_id=warehouse_id,
        request_id=payload.request_id,
        source_box_id=source_box.id,
        created_by=current_user.id,
    )
    db.add(new_box)
    db.flush()
    plan.destination_box_id = new_box.id
    db.add(plan)
    db.flush()
    db.add_all(
        [
            ReorganizationStep(
                plan_id=plan.id,
                item_id=item.id,
                source_box_id=source_box.id,
                destination_box_id=new_box.id,
                item_version=item.version,
            )
            for item in selected_items
        ]
    )
    record_activity(
        db,
        warehouse_id=warehouse_id,
        actor_user_id=current_user.id,
        event_type="box.created",
        entity_type="box",
        entity_id=new_box.id,
        metadata={"name": new_box.name},
    )
    append_change_log(
        db,
        warehouse_id=warehouse_id,
        entity_type="box",
        entity_id=new_box.id,
        action="create",
        entity_version=new_box.version,
        payload={
            "name": new_box.name,
            "parent_box_id": new_box.parent_box_id,
            "is_inbound": new_box.is_inbound,
            "kind": new_box.kind,
        },
    )
    try:
        db.commit()
    except IntegrityError as exc:
        db.rollback()
        existing = db.scalar(
            select(ReorganizationPlan).where(
                ReorganizationPlan.warehouse_id == warehouse_id,
                ReorganizationPlan.request_id == payload.request_id,
            )
        )
        if existing is not None:
            return serialize_plan(db, existing)
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Ya hay una organización en curso. Continúala o cancélala antes de crear otra.",
        ) from exc
    db.refresh(plan)
    return serialize_plan(db, plan)


@router.get("/plans/{plan_id}", response_model=ReorganizationPlanResponse)
def get_plan(
    warehouse_id: str,
    plan_id: str,
    _membership=Depends(require_warehouse_administrator),
    db: Session = Depends(get_db),
) -> ReorganizationPlanResponse:
    return serialize_plan(db, _get_plan(db, warehouse_id, plan_id))


@router.patch("/plans/{plan_id}/steps/{step_id}", response_model=ReorganizationPlanResponse)
def update_step(
    warehouse_id: str,
    plan_id: str,
    step_id: str,
    payload: ReorganizationStepUpdateRequest,
    _membership=Depends(require_warehouse_administrator),
    db: Session = Depends(get_db),
) -> ReorganizationPlanResponse:
    lock_warehouse_for_write(db, warehouse_id)
    plan = _get_plan(db, warehouse_id, plan_id, for_update=True)
    if plan.status != "active":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only an active reorganization plan can be edited",
        )
    step = db.scalar(
        select(ReorganizationStep)
        .where(
            ReorganizationStep.id == step_id,
            ReorganizationStep.plan_id == plan.id,
        )
        .with_for_update()
    )
    if step is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reorganization step not found")
    assert_transfer_write_allowed(
        db,
        warehouse_id=warehouse_id,
        item_ids=[step.item_id],
        box_ids=[
            step.source_box_id,
            step.destination_box_id,
            *([payload.destination_box_id] if payload.destination_box_id else []),
        ],
    )
    if step.status not in ("pending", "conflict"):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only pending steps or conflicts can be resolved",
        )

    item = db.scalar(
        select(Item)
        .where(Item.id == step.item_id, Item.warehouse_id == warehouse_id)
        .with_for_update()
    )
    if payload.action == "exclude":
        if step.status != "pending":
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="Solo se pueden excluir pasos pendientes.",
            )
        step.status = "excluded"
        step.conflict_reason = None
    elif payload.action == "skip":
        step.status = "skipped"
        step.conflict_reason = None
    elif payload.action == "accept_location":
        if item is None or item.deleted_at is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="El artículo ya no está disponible. Omite el paso o revisa su ubicación.",
            )
        current_box = db.scalar(
            select(Box)
            .where(
                Box.id == item.box_id,
                Box.warehouse_id == warehouse_id,
                Box.deleted_at.is_(None),
            )
            .with_for_update()
        )
        if current_box is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="La caja actual del artículo ya no está disponible. Omite el paso o elige otra ubicación.",
            )
        step.source_box_id = item.box_id
        step.item_version = item.version
        step.status = "resolved"
        step.conflict_reason = None
    elif payload.action == "retarget":
        if not payload.destination_box_id:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Indica una caja de destino.",
            )
        if item is None or item.deleted_at is not None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="El artículo ya no está disponible. Omite el paso o revisa su ubicación.",
            )
        current_box = db.scalar(
            select(Box)
            .where(
                Box.id == item.box_id,
                Box.warehouse_id == warehouse_id,
                Box.deleted_at.is_(None),
            )
            .with_for_update()
        )
        if current_box is None:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="La caja actual del artículo ya no está disponible. Omite el paso o revisa su ubicación.",
            )
        destination = get_valid_destination(
            db,
            warehouse_id=warehouse_id,
            destination_box_id=payload.destination_box_id,
            current_box_id=item.box_id,
        )
        step.source_box_id = item.box_id
        step.destination_box_id = destination.id
        step.item_version = item.version
        step.status = "pending"
        step.confirmation_id = None
        step.group_seq = None
        step.undo_id = None
        step.conflict_reason = None

    plan.version += 1
    db.commit()
    db.refresh(plan)
    return serialize_plan(db, plan)


@router.post(
    "/plans/{plan_id}/confirmations",
    response_model=ReorganizationConfirmationResponse,
)
def confirm_group(
    warehouse_id: str,
    plan_id: str,
    payload: ReorganizationConfirmationRequest,
    _membership=Depends(require_warehouse_administrator),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReorganizationConfirmationResponse:
    lock_warehouse_for_write(db, warehouse_id)
    plan = _get_plan(db, warehouse_id, plan_id, for_update=True)
    confirmation_results = dict(plan.confirmation_results or {})
    previous_result = confirmation_results.get(payload.confirmation_id)
    selected_ids = sorted(set(payload.selected_step_ids))
    if previous_result is not None:
        if previous_result.get("selected_step_ids") != selected_ids:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="confirmation_id ya se usó para otro grupo.",
            )
        return ReorganizationConfirmationResponse(
            confirmation_id=payload.confirmation_id,
            applied_step_ids=previous_result["applied_step_ids"],
            conflict_step_ids=previous_result["conflict_step_ids"],
            pending_step_ids=previous_result["pending_step_ids"],
            idempotent_replay=True,
            plan=serialize_plan(db, plan),
        )
    if plan.status != "active":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only an active reorganization plan can be confirmed",
        )
    if not selected_ids:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Selecciona al menos un artículo del grupo para confirmar.",
        )

    selected_steps = list(
        db.scalars(
            select(ReorganizationStep)
            .where(
                ReorganizationStep.plan_id == plan.id,
                ReorganizationStep.id.in_(selected_ids),
            )
            .order_by(ReorganizationStep.id)
            .with_for_update()
        ).all()
    )
    if len(selected_steps) != len(selected_ids):
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Reorganization step not found")
    group_key = {(step.source_box_id, step.destination_box_id) for step in selected_steps}
    if len(group_key) != 1:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="Confirma los artículos de un solo grupo cada vez.",
        )
    if any(step.status != "pending" for step in selected_steps):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Solo se pueden confirmar artículos pendientes. Revisa los conflictos del grupo.",
        )

    item_ids = sorted({step.item_id for step in selected_steps})
    assert_transfer_write_allowed(
        db,
        warehouse_id=warehouse_id,
        item_ids=item_ids,
        box_ids=[box_id for step in selected_steps for box_id in (step.source_box_id, step.destination_box_id)],
    )
    items_by_id = {
        item.id: item
        for item in db.scalars(
            select(Item)
            .where(Item.warehouse_id == warehouse_id, Item.id.in_(item_ids))
            .order_by(Item.id)
            .with_for_update()
        ).all()
    }
    group_seq = plan.version + 1
    applied_ids: list[str] = []
    conflict_ids: list[str] = []
    for step in selected_steps:
        item = items_by_id.get(step.item_id)
        conflict_reason: str | None = None
        if item is None:
            conflict_reason = "El artículo ya no existe en este almacén."
        elif item.deleted_at is not None:
            conflict_reason = "El artículo está en la papelera."
        elif item.box_id != step.source_box_id:
            conflict_reason = "El artículo ya no está en la caja de origen prevista."
        elif item.version != step.item_version:
            conflict_reason = "El artículo cambió desde que se creó el plan."

        destination: Box | None = None
        if conflict_reason is None and item is not None:
            try:
                destination = get_valid_destination(
                    db,
                    warehouse_id=warehouse_id,
                    destination_box_id=step.destination_box_id,
                    current_box_id=item.box_id,
                )
                move_item(
                    db,
                    warehouse_id=warehouse_id,
                    actor_user_id=current_user.id,
                    item=item,
                    target_box=destination,
                )
            except HTTPException as exc:
                conflict_reason = str(exc.detail)

        step.confirmation_id = payload.confirmation_id
        step.group_seq = group_seq
        step.undo_id = None
        if conflict_reason is None:
            step.status = "done"
            step.conflict_reason = None
            if item is not None:
                step.item_version = item.version
            applied_ids.append(step.id)
        else:
            step.status = "conflict"
            step.conflict_reason = conflict_reason
            conflict_ids.append(step.id)

    plan.version = group_seq
    source_box_id, destination_box_id = next(iter(group_key))
    pending_ids = list(
        db.scalars(
            select(ReorganizationStep.id)
            .where(
                ReorganizationStep.plan_id == plan.id,
                ReorganizationStep.source_box_id == source_box_id,
                ReorganizationStep.destination_box_id == destination_box_id,
                ReorganizationStep.status == "pending",
            )
            .order_by(ReorganizationStep.id)
        ).all()
    )
    result_record = {
        "selected_step_ids": selected_ids,
        "applied_step_ids": applied_ids,
        "conflict_step_ids": conflict_ids,
        "pending_step_ids": pending_ids,
        "group_seq": group_seq,
    }
    confirmation_results[payload.confirmation_id] = result_record
    plan.confirmation_results = confirmation_results
    db.commit()
    db.refresh(plan)
    return ReorganizationConfirmationResponse(
        confirmation_id=payload.confirmation_id,
        applied_step_ids=applied_ids,
        conflict_step_ids=conflict_ids,
        pending_step_ids=pending_ids,
        idempotent_replay=False,
        plan=serialize_plan(db, plan),
    )


@router.get(
    "/plans/{plan_id}/confirmations/{confirmation_id}",
    response_model=ReorganizationConfirmationStatusResponse,
)
def get_confirmation_status(
    warehouse_id: str,
    plan_id: str,
    confirmation_id: str,
    _membership=Depends(require_warehouse_administrator),
    db: Session = Depends(get_db),
) -> ReorganizationConfirmationStatusResponse:
    plan = _get_plan(db, warehouse_id, plan_id)
    result = (plan.confirmation_results or {}).get(confirmation_id)
    if result is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Confirmation not found",
        )
    return ReorganizationConfirmationStatusResponse(
        confirmation_id=confirmation_id,
        status="applied",
        result=ReorganizationConfirmationResponse(
            confirmation_id=confirmation_id,
            applied_step_ids=result["applied_step_ids"],
            conflict_step_ids=result["conflict_step_ids"],
            pending_step_ids=result["pending_step_ids"],
            idempotent_replay=False,
            plan=serialize_plan(db, plan),
        ),
    )


@router.post("/plans/{plan_id}/undo", response_model=ReorganizationUndoResponse)
def undo_last_confirmation(
    warehouse_id: str,
    plan_id: str,
    payload: ReorganizationUndoRequest,
    _membership=Depends(require_warehouse_administrator),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReorganizationUndoResponse:
    lock_warehouse_for_write(db, warehouse_id)
    plan = _get_plan(db, warehouse_id, plan_id, for_update=True)
    undo_results = dict(plan.undo_results or {})
    previous_result = undo_results.get(payload.undo_id)
    if previous_result is not None:
        return ReorganizationUndoResponse(
            undo_id=payload.undo_id,
            restored_step_ids=previous_result["restored_step_ids"],
            conflict_step_ids=previous_result["conflict_step_ids"],
            idempotent_replay=True,
            plan=serialize_plan(db, plan),
        )
    if plan.status != "active":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only an active reorganization plan can be undone",
        )

    done_steps = list(
        db.scalars(
            select(ReorganizationStep)
            .where(
                ReorganizationStep.plan_id == plan.id,
                ReorganizationStep.status == "done",
                ReorganizationStep.group_seq.is_not(None),
            )
            .order_by(ReorganizationStep.id)
            .with_for_update()
        ).all()
    )
    latest_group_seq = max((step.group_seq or 0 for step in done_steps), default=0)
    if latest_group_seq == 0:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="No confirmed group is available to undo.",
        )
    latest_steps = [step for step in done_steps if step.group_seq == latest_group_seq]
    item_ids = sorted({step.item_id for step in latest_steps})
    assert_transfer_write_allowed(
        db,
        warehouse_id=warehouse_id,
        item_ids=item_ids,
        box_ids=[box_id for step in latest_steps for box_id in (step.source_box_id, step.destination_box_id)],
    )
    items_by_id = {
        item.id: item
        for item in db.scalars(
            select(Item)
            .where(Item.warehouse_id == warehouse_id, Item.id.in_(item_ids))
            .order_by(Item.id)
            .with_for_update()
        ).all()
    }
    source_ids = sorted({step.source_box_id for step in latest_steps})
    source_boxes = {
        box.id: box
        for box in db.scalars(
            select(Box)
            .where(Box.warehouse_id == warehouse_id, Box.id.in_(source_ids))
            .order_by(Box.id)
            .with_for_update()
        ).all()
    }

    restored_ids: list[str] = []
    conflict_ids: list[str] = []
    for step in latest_steps:
        item = items_by_id.get(step.item_id)
        source_box = source_boxes.get(step.source_box_id)
        conflict_reason: str | None = None
        if item is None:
            conflict_reason = "El artículo ya no existe en este almacén."
        elif item.deleted_at is not None:
            conflict_reason = "El artículo está en la papelera."
        elif item.box_id != step.destination_box_id:
            conflict_reason = "El artículo cambió de caja después de confirmar el traslado."
        elif item.version != step.item_version:
            conflict_reason = "El artículo cambió después de confirmar el traslado."
        elif source_box is None or source_box.deleted_at is not None:
            conflict_reason = "La caja de origen ya no está disponible."
        elif source_box.kind != "normal":
            conflict_reason = "La caja de origen no admite este artículo."

        if conflict_reason is None and item is not None and source_box is not None:
            try:
                move_item(
                    db,
                    warehouse_id=warehouse_id,
                    actor_user_id=current_user.id,
                    item=item,
                    target_box=source_box,
                )
            except HTTPException as exc:
                conflict_reason = str(exc.detail)

        step.undo_id = payload.undo_id
        if conflict_reason is None:
            step.status = "pending"
            step.conflict_reason = None
            if item is not None:
                step.item_version = item.version
            restored_ids.append(step.id)
        else:
            step.status = "conflict"
            step.conflict_reason = conflict_reason
            conflict_ids.append(step.id)

    confirmation_id = latest_steps[0].confirmation_id
    result_record = {
        "confirmation_id": confirmation_id,
        "restored_step_ids": restored_ids,
        "conflict_step_ids": conflict_ids,
    }
    undo_results[payload.undo_id] = result_record
    plan.undo_results = undo_results
    plan.version += 1
    db.commit()
    db.refresh(plan)
    return ReorganizationUndoResponse(
        undo_id=payload.undo_id,
        restored_step_ids=restored_ids,
        conflict_step_ids=conflict_ids,
        idempotent_replay=False,
        plan=serialize_plan(db, plan),
    )


@router.post("/plans/{plan_id}/close", response_model=ReorganizationPlanResponse)
def close_plan(
    warehouse_id: str,
    plan_id: str,
    _membership=Depends(require_warehouse_administrator),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReorganizationPlanResponse:
    lock_warehouse_for_write(db, warehouse_id)
    plan = _get_plan(db, warehouse_id, plan_id, for_update=True)
    if plan.status == "completed":
        return serialize_plan(db, plan)
    if plan.status != "active":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only an active reorganization plan can be closed",
        )
    open_steps = db.scalar(
        select(func.count(ReorganizationStep.id)).where(
            ReorganizationStep.plan_id == plan.id,
            ReorganizationStep.status.in_(("pending", "conflict")),
        )
    )
    if open_steps:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Resuelve o excluye todos los pasos pendientes antes de cerrar el plan.",
        )
    plan.status = "completed"
    plan.closed_by = current_user.id
    plan.version += 1
    db.commit()
    db.refresh(plan)
    return serialize_plan(db, plan)


@router.post("/plans/{plan_id}/cancel", response_model=ReorganizationPlanResponse)
def cancel_plan(
    warehouse_id: str,
    plan_id: str,
    _membership=Depends(require_warehouse_administrator),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ReorganizationPlanResponse:
    lock_warehouse_for_write(db, warehouse_id)
    plan = _get_plan(db, warehouse_id, plan_id, for_update=True)
    if plan.status == "cancelled":
        return serialize_plan(db, plan)
    if plan.status != "active":
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Only an active reorganization plan can be cancelled",
        )
    plan.status = "cancelled"
    plan.closed_by = current_user.id
    plan.version += 1
    db.commit()
    db.refresh(plan)
    return serialize_plan(db, plan)
