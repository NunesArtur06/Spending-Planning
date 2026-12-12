from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.api.deps import ensure_owned_optional, get_owned, get_user
from app.db.session import get_db
from app.models.domain import (
    Account,
    Goal,
    PaycheckAllocation,
    PaycheckRun,
    PaycheckRunItem,
    Transaction,
    User,
)
from app.schemas.finance import (
    AllocationOut,
    AllocationsBulkUpdate,
    AllocationSimStepOut,
    AllocationSimulateRequest,
    AllocationSimulateResponse,
    PaycheckRunCreate,
    PaycheckRunItemOut,
    PaycheckRunItemUpdate,
    PaycheckRunOut,
)
from app.services.paycheck_router import PaycheckRouterService, PaycheckRunService

router = APIRouter(tags=["paycheck"])
router_service = PaycheckRouterService()
run_service = PaycheckRunService()


# --- Regras de distribuição ---
@router.get("/paycheck-allocations", response_model=list[AllocationOut])
def list_allocations(user: User = Depends(get_user), db: Session = Depends(get_db)) -> list[AllocationOut]:
    rows = db.scalars(
        select(PaycheckAllocation).where(PaycheckAllocation.user_id == user.id).order_by(PaycheckAllocation.priority_order)
    ).all()
    return [AllocationOut.model_validate(r) for r in rows]


@router.put("/paycheck-allocations", response_model=list[AllocationOut])
def replace_allocations(
    payload: AllocationsBulkUpdate, user: User = Depends(get_user), db: Session = Depends(get_db)
) -> list[AllocationOut]:
    for item in payload.allocations:
        ensure_owned_optional(db, Account, item.target_account_id, user.id, "Conta destino")
        ensure_owned_optional(db, Goal, item.goal_id, user.id, "Meta")
    pct_total = sum(i.value for i in payload.allocations if i.allocation_type == "percentage")
    if pct_total > 100:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail=f"As fatias percentuais somam {pct_total:.0f}% da renda (máximo 100%).",
        )

    db.execute(delete(PaycheckAllocation).where(PaycheckAllocation.user_id == user.id))
    created = [PaycheckAllocation(user_id=user.id, **item.model_dump()) for item in payload.allocations]
    db.add_all(created)
    db.commit()
    created.sort(key=lambda r: r.priority_order)
    return [AllocationOut.model_validate(r) for r in created]


@router.post("/paycheck-allocations/simulate", response_model=AllocationSimulateResponse)
def simulate_paycheck(
    payload: AllocationSimulateRequest, user: User = Depends(get_user), db: Session = Depends(get_db)
) -> AllocationSimulateResponse:
    rows = db.scalars(select(PaycheckAllocation).where(PaycheckAllocation.user_id == user.id)).all()
    sim = router_service.simulate(payload.income_amount, list(rows))
    return AllocationSimulateResponse(
        income_amount=sim.income_amount,
        total_allocated=sim.total_allocated,
        unallocated_remainder=sim.unallocated_remainder,
        steps=[AllocationSimStepOut(**s.__dict__) for s in sim.steps],
    )


# --- Execução mensal (checklist) ---
def _run_out(db: Session, run: PaycheckRun) -> PaycheckRunOut:
    items = run_service.items(db, run.id)
    return PaycheckRunOut(
        id=run.id,
        month=run.month,
        income_amount=run.income_amount,
        income_date=run.income_date,
        income_transaction_id=run.income_transaction_id,
        items=[PaycheckRunItemOut.model_validate(i) for i in items],
        executed_count=sum(1 for i in items if i.executed),
        reconciled_count=sum(1 for i in items if i.matched_transaction_id),
    )


def _owned_item(db: Session, item_id: str, user_id: str) -> PaycheckRunItem:
    item = db.scalar(
        select(PaycheckRunItem)
        .join(PaycheckRun, PaycheckRun.id == PaycheckRunItem.run_id)
        .where(PaycheckRunItem.id == item_id, PaycheckRun.user_id == user_id)
    )
    if item is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Item do checklist não encontrado.")
    return item


@router.get("/paycheck-runs", response_model=PaycheckRunOut | None)
def get_run(
    month: str = Query(pattern=r"^\d{4}-(0[1-9]|1[0-2])$"), user: User = Depends(get_user), db: Session = Depends(get_db)
) -> PaycheckRunOut | None:
    run = run_service.get_run(db, user.id, month)
    return _run_out(db, run) if run else None


@router.post("/paycheck-runs", response_model=PaycheckRunOut, status_code=status.HTTP_201_CREATED)
def create_run(payload: PaycheckRunCreate, user: User = Depends(get_user), db: Session = Depends(get_db)) -> PaycheckRunOut:
    """Gera o checklist do mês a partir de um lançamento de salário ou de valor + data informados."""
    if payload.income_transaction_id:
        tx = get_owned(db, Transaction, payload.income_transaction_id, user.id, "Lançamento")
        if tx.amount <= 0:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="O salário precisa ser uma entrada (valor positivo).")
        amount, when, tx_id = tx.amount, tx.occurred_at, tx.id
    elif payload.income_amount and payload.income_date:
        amount, when, tx_id = payload.income_amount, payload.income_date, None
    else:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_ENTITY,
            detail="Informe income_transaction_id ou income_amount + income_date.",
        )
    run = run_service.create_run(
        db, user.id, income_amount=amount, income_date=when, income_transaction_id=tx_id, replace=payload.replace
    )
    db.commit()
    return _run_out(db, run)


@router.patch("/paycheck-runs/items/{item_id}", response_model=PaycheckRunItemOut)
def update_run_item(
    item_id: str, payload: PaycheckRunItemUpdate, user: User = Depends(get_user), db: Session = Depends(get_db)
) -> PaycheckRunItemOut:
    item = _owned_item(db, item_id, user.id)
    updates = payload.model_dump(exclude_unset=True)
    if "matched_transaction_id" in updates:
        if updates["matched_transaction_id"]:
            get_owned(db, Transaction, updates["matched_transaction_id"], user.id, "Lançamento")
            item.executed = True
        item.matched_transaction_id = updates["matched_transaction_id"]
    if "executed" in updates:
        item.executed = bool(updates["executed"])
        if not item.executed:
            item.matched_transaction_id = None
    db.commit()
    db.refresh(item)
    return PaycheckRunItemOut.model_validate(item)


@router.delete("/paycheck-runs/{run_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_run(run_id: str, user: User = Depends(get_user), db: Session = Depends(get_db)) -> None:
    db.delete(get_owned(db, PaycheckRun, run_id, user.id, "Checklist"))
    db.commit()
