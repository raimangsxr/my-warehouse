from datetime import UTC, datetime

from app.schemas.reorganization import (
    ReorganizationConfirmationResponse,
    ReorganizationErrorResponse,
    ReorganizationPlanResponse,
)


def test_reorganization_response_schemas_accept_the_shared_contract_example():
    now = datetime.now(UTC).isoformat().replace("+00:00", "Z")
    box = {
        "id": "box-source",
        "name": "Garaje",
        "short_code": "GAR1",
        "kind": "normal",
        "is_inbound": False,
        "deleted_at": None,
        "path": ["Garaje"],
        "path_ids": ["box-source"],
    }
    destination = {**box, "id": "box-destination", "name": "Trastero", "short_code": "TRA2"}
    step = {
        "id": "step-1",
        "item_id": "item-1",
        "source_box_id": "box-source",
        "destination_box_id": "box-destination",
        "item_version": 3,
        "status": "pending",
        "confirmation_id": None,
        "group_seq": None,
        "undo_id": None,
        "conflict_reason": None,
        "item": {
            "id": "item-1",
            "name": "Taladro",
            "photo_url": None,
            "version": 3,
            "box_id": "box-source",
            "deleted_at": None,
        },
        "source_box": box,
        "destination_box": destination,
        "current_box": box,
        "current_version": 3,
    }
    plan_payload = {
        "id": "plan-1",
        "warehouse_id": "warehouse-1",
        "request_id": "request-123456",
        "status": "active",
        "source_box": box,
        "destination_box": destination,
        "version": 1,
        "created_by": "user-1",
        "closed_by": None,
        "created_at": now,
        "updated_at": now,
        "groups": [
            {
                "id": "box-source:box-destination",
                "sequence": 1,
                "source_box": box,
                "destination_box": destination,
                "steps": [step],
                "requires_staging": False,
            }
        ],
        "steps": [step],
        "progress": {"total_steps": 1, "completed_steps": 0, "remaining_steps": 1, "percent": 0},
        "summary": {
            "total_steps": 1,
            "moved_items": 0,
            "omitted_items": 0,
            "excluded_items": 0,
            "pending_items": 1,
            "conflict_items": 0,
        },
        "can_undo": False,
    }

    plan = ReorganizationPlanResponse.model_validate(plan_payload)
    confirmation = ReorganizationConfirmationResponse.model_validate(
        {
            "confirmation_id": "confirm-123456",
            "applied_step_ids": [],
            "conflict_step_ids": [],
            "pending_step_ids": ["step-1"],
            "idempotent_replay": False,
            "plan": plan_payload,
        }
    )
    error = ReorganizationErrorResponse.model_validate(
        {
            "code": "invalid_destination",
            "message": "El destino no es válido.",
            "step_id": "step-1",
            "current_box": box,
            "current_version": 3,
            "suggestion": "Elige otra caja normal activa.",
        }
    )

    assert plan.model_dump(mode="json") == plan_payload
    assert confirmation.plan.id == plan.id
    assert error.current_box.id == "box-source"
