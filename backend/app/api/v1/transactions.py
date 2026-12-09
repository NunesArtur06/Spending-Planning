from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.core.auth import CurrentUser, get_current_user
from app.db.session import get_db
from app.models.domain import Transaction
from app.schemas.finance import TransactionOut, TransactionPageOut, TransactionUpdate
from app.services.dashboard_service import month_bounds

router = APIRouter(prefix="/transactions", tags=["transactions"])


@router.get("", response_model=TransactionPageOut)
def list_transactions(
    month: str | None = Query(default=None, pattern=r"^\d{4}-\d{2}$"),
    account_id: str | None = Query(default=None),
    category_id: str | None = Query(default=None),
    kind: str | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=200),
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TransactionPageOut:
    stmt = select(Transaction).where(Transaction.user_id == current_user.id)

    if month:
        start_dt, end_dt = month_bounds(month)
        stmt = stmt.where(Transaction.occurred_at >= start_dt, Transaction.occurred_at <= end_dt)
    if account_id:
        stmt = stmt.where(Transaction.account_id == account_id)
    if category_id:
        stmt = stmt.where(Transaction.category_id == category_id)
    if kind:
        stmt = stmt.where(Transaction.kind == kind)
    if search and search.strip():
        pattern = f"%{search.strip()}%"
        stmt = stmt.where(
            or_(
                Transaction.clean_description.ilike(pattern),
                Transaction.raw_description.ilike(pattern),
                Transaction.source_file.ilike(pattern),
            )
        )

    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    rows = db.scalars(
        stmt.order_by(Transaction.occurred_at.desc(), Transaction.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
    ).all()

    return TransactionPageOut(
        total=total,
        page=page,
        page_size=page_size,
        items=[TransactionOut.model_validate(r) for r in rows],
    )


@router.patch("/{transaction_id}", response_model=TransactionOut)
def update_transaction(
    transaction_id: str,
    payload: TransactionUpdate,
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> TransactionOut:
    tx = db.scalar(
        select(Transaction).where(
            Transaction.id == transaction_id, Transaction.user_id == current_user.id
        )
    )
    if tx is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Transaction not found.")

    updates = payload.model_dump(exclude_unset=True)
    if "linked_transaction_id" in updates and updates["linked_transaction_id"]:
        target = db.scalar(
            select(Transaction).where(
                Transaction.id == updates["linked_transaction_id"],
                Transaction.user_id == current_user.id,
            )
        )
        if target is None:
            raise HTTPException(
                status_code=status.HTTP_404_NOT_FOUND,
                detail="Linked transaction not found.",
            )

    for field, value in updates.items():
        setattr(tx, field, value)

    if tx.kind != "expense":
        tx.category_id = None

    db.commit()
    db.refresh(tx)
    return TransactionOut.model_validate(tx)
