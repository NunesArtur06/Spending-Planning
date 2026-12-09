from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.core.auth import CurrentUser, get_current_user
from app.db.seed import ensure_user_seeded
from app.db.session import get_db
from app.schemas.finance import DashboardSummaryOut
from app.services.dashboard_service import DashboardService

router = APIRouter(prefix="/dashboard", tags=["dashboard"])
dashboard_service = DashboardService()


@router.get("/summary", response_model=DashboardSummaryOut)
def get_dashboard_summary(
    month: str = Query(
        default_factory=lambda: date.today().strftime("%Y-%m"),
        pattern=r"^\d{4}-\d{2}$",
    ),
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> DashboardSummaryOut:
    ensure_user_seeded(db, current_user.id, current_user.email)
    data = dashboard_service.build_summary(db, current_user.id, month)
    return DashboardSummaryOut.model_validate(data)
