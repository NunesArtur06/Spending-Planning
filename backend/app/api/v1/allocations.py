from fastapi import APIRouter, Depends
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core.auth import CurrentUser, get_current_user
from app.db.seed import ensure_user_seeded
from app.db.session import get_db
from app.models.domain import PaycheckAllocation
from app.schemas.finance import (
    AllocationOut,
    AllocationsBulkUpdate,
    AllocationSimStepOut,
    AllocationSimulateRequest,
    AllocationSimulateResponse,
)
from app.services.paycheck_router import PaycheckRouterService

router = APIRouter(prefix="/paycheck-allocations", tags=["paycheck-allocations"])
router_service = PaycheckRouterService()


@router.get("", response_model=list[AllocationOut])
def list_allocations(
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AllocationOut]:
    rows = db.scalars(
        select(PaycheckAllocation)
        .where(PaycheckAllocation.user_id == current_user.id)
        .order_by(PaycheckAllocation.priority_order.asc())
    ).all()
    return [AllocationOut.model_validate(r) for r in rows]


@router.put("", response_model=list[AllocationOut])
def replace_allocations(
    payload: AllocationsBulkUpdate,
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AllocationOut]:
    ensure_user_seeded(db, current_user.id, current_user.email)
    db.execute(
        delete(PaycheckAllocation).where(PaycheckAllocation.user_id == current_user.id)
    )
    created: list[PaycheckAllocation] = []
    for item in payload.allocations:
        row = PaycheckAllocation(user_id=current_user.id, **item.model_dump())
        db.add(row)
        created.append(row)
    db.commit()
    for row in created:
        db.refresh(row)
    created.sort(key=lambda r: r.priority_order)
    return [AllocationOut.model_validate(r) for r in created]


@router.post("/simulate", response_model=AllocationSimulateResponse)
def simulate_paycheck(
    payload: AllocationSimulateRequest,
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AllocationSimulateResponse:
    rows = db.scalars(
        select(PaycheckAllocation)
        .where(PaycheckAllocation.user_id == current_user.id)
        .order_by(PaycheckAllocation.priority_order.asc())
    ).all()
    sim = router_service.simulate(payload.income_amount, rows)
    return AllocationSimulateResponse(
        income_amount=sim.income_amount,
        total_allocated=sim.total_allocated,
        unallocated_remainder=sim.unallocated_remainder,
        steps=[
            AllocationSimStepOut(
                id=s.id,
                label=s.label,
                allocation_type=s.allocation_type,  # type: ignore[arg-type]
                value=s.value,
                allocated_amount=s.allocated_amount,
                share_of_income_pct=s.share_of_income_pct,
                remaining_after=s.remaining_after,
                target_account_id=s.target_account_id,
                goal_id=s.goal_id,
                priority_order=s.priority_order,
            )
            for s in sim.steps
        ],
    )
