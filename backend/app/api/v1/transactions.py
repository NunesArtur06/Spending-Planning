from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, or_, select
from sqlalchemy.orm import Session

from app.api.deps import ensure_owned_optional, get_owned, get_user
from app.db.session import get_db
from app.models.domain import Account, Category, Transaction, User, new_uuid
from app.schemas.finance import (
    TransactionCreate,
    TransactionOut,
    TransactionPageOut,
    TransactionUpdate,
)
from app.services.balances import recalculate_balances
from app.services.dashboard_service import month_bounds

router = APIRouter(prefix="/transactions", tags=["transactions"])


@router.get("", response_model=TransactionPageOut)
def list_transactions(
    month: str | None = Query(default=None, pattern=r"^\d{4}-(0[1-9]|1[0-2])$"),
    account_id: str | None = Query(default=None),
    category_id: str | None = Query(default=None),
    kind: str | None = Query(default=None),
    search: str | None = Query(default=None, max_length=200),
    uncategorized: bool = Query(default=False),
    page: int = Query(default=1, ge=1),
    page_size: int = Query(default=50, ge=1, le=500),
    user: User = Depends(get_user),
    db: Session = Depends(get_db),
) -> TransactionPageOut:
    stmt = select(Transaction).where(Transaction.user_id == user.id)
    if month:
        start_dt, end_dt = month_bounds(month)
        stmt = stmt.where(Transaction.occurred_at >= start_dt, Transaction.occurred_at <= end_dt)
    if account_id:
        stmt = stmt.where(Transaction.account_id == account_id)
    if category_id:
        stmt = stmt.where(Transaction.category_id == category_id)
    if kind:
        stmt = stmt.where(Transaction.kind == kind)
    if uncategorized:
        stmt = stmt.where(Transaction.kind == "expense", Transaction.category_id.is_(None))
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
        stmt.order_by(Transaction.occurred_at.desc(), Transaction.id.desc()).offset((page - 1) * page_size).limit(page_size)
    ).all()
    return TransactionPageOut(
        total=total, page=page, page_size=page_size, items=[TransactionOut.model_validate(r) for r in rows]
    )


@router.post("", response_model=TransactionOut, status_code=status.HTTP_201_CREATED)
def create_transaction(
    payload: TransactionCreate, user: User = Depends(get_user), db: Session = Depends(get_db)
) -> TransactionOut:
    """Lançamento manual (ex.: dinheiro vivo)."""
    get_owned(db, Account, payload.account_id, user.id, "Conta")
    ensure_owned_optional(db, Category, payload.category_id, user.id, "Categoria")
    tx = Transaction(
        user_id=user.id,
        account_id=payload.account_id,
        category_id=payload.category_id if payload.kind == "expense" else None,
        external_id=f"manual:{new_uuid()}",
        occurred_at=payload.occurred_at,
        amount=payload.amount,
        raw_description=payload.description,
        clean_description=payload.description,
        kind=payload.kind,
        source_file="manual",
        is_manual=True,
    )
    db.add(tx)
    db.flush()
    recalculate_balances(db, user.id, {payload.account_id})
    db.commit()
    db.refresh(tx)
    return TransactionOut.model_validate(tx)


@router.patch("/{transaction_id}", response_model=TransactionOut)
def update_transaction(
    transaction_id: str, payload: TransactionUpdate, user: User = Depends(get_user), db: Session = Depends(get_db)
) -> TransactionOut:
    tx = get_owned(db, Transaction, transaction_id, user.id, "Lançamento")
    updates = payload.model_dump(exclude_unset=True)

    if updates.get("linked_transaction_id"):
        if updates["linked_transaction_id"] == tx.id:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Um lançamento não pode ser vinculado a ele mesmo.")
        get_owned(db, Transaction, updates["linked_transaction_id"], user.id, "Lançamento vinculado")
    ensure_owned_optional(db, Category, updates.get("category_id"), user.id, "Categoria")

    for field, value in updates.items():
        setattr(tx, field, value)
    if "kind" in updates or "category_id" in updates:
        # Edição manual vence regras automáticas daqui em diante.
        tx.is_manual = True
        tx.applied_rule_id = None
    if tx.kind != "expense":
        tx.category_id = None

    db.commit()
    db.refresh(tx)
    return TransactionOut.model_validate(tx)


@router.delete("/{transaction_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_transaction(transaction_id: str, user: User = Depends(get_user), db: Session = Depends(get_db)) -> None:
    tx = get_owned(db, Transaction, transaction_id, user.id, "Lançamento")
    account_id = tx.account_id
    db.delete(tx)
    db.flush()
    recalculate_balances(db, user.id, {account_id})
    db.commit()
