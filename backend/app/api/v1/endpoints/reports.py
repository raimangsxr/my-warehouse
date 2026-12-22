from fastapi import APIRouter, Depends, Query, Response
from sqlalchemy.orm import Session

from app.api.deps import get_current_user, require_warehouse_administrator
from app.db.session import get_db
from app.models.user import User
from app.schemas.inventory_report import InventoryReportResponse
from app.services.inventory_report import build_inventory_report

router = APIRouter(prefix="/warehouses/{warehouse_id}/report", tags=["reports"])


@router.get("", response_model=InventoryReportResponse)
def get_inventory_report(
    warehouse_id: str,
    response: Response,
    box_id: str | None = Query(default=None, max_length=36),
    include_subboxes: bool = Query(default=True),
    _membership=Depends(require_warehouse_administrator),
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> InventoryReportResponse:
    """Formal inventory report of a warehouse or of one box, for its Administrators only."""
    # The report carries private inventory data: never store it in shared or browser caches.
    response.headers["Cache-Control"] = "private, no-store"
    return build_inventory_report(
        db,
        warehouse_id=warehouse_id,
        current_user=current_user,
        box_id=box_id,
        include_subboxes=include_subboxes,
    )
