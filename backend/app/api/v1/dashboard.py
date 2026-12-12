from datetime import date

from fastapi import APIRouter, Depends, Query
from sqlalchemy.orm import Session

from app.api.deps import get_today, get_user
from app.db.session import get_db
from app.models.domain import User
from app.schemas.finance import DashboardSummaryOut
from app.services.dashboard_service import DashboardService

router = APIRouter(prefix="/dashboard", tags=["dashboard"])
dashboard_service = DashboardService()


@router.get("/summary", response_model=DashboardSummaryOut)
def get_dashboard_summary(
    month: str = Query(default_factory=lambda: date.today().strftime("%Y-%m"), pattern=r"^\d{4}-(0[1-9]|1[0-2])$"),
    user: User = Depends(get_user),
    db: Session = Depends(get_db),
    today: date = Depends(get_today),
) -> DashboardSummaryOut:
    return DashboardSummaryOut.model_validate(dashboard_service.build_summary(db, user.id, month, today=today))
