from datetime import date

from fastapi import APIRouter, Depends, Query, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_owned, get_user
from app.db.session import get_db
from app.models.domain import Account, Transaction, User
from app.schemas.finance import (
    AccountBalancePoint,
    AccountCreate,
    AccountOut,
    AccountUpdate,
)
from app.services.balances import recalculate_balances

router = APIRouter(prefix="/accounts", tags=["accounts"])


@router.get("", response_model=list[AccountOut])
def list_accounts(user: User = Depends(get_user), db: Session = Depends(get_db)) -> list[AccountOut]:
    rows = db.scalars(select(Account).where(Account.user_id == user.id).order_by(Account.name)).all()
    return [AccountOut.model_validate(r) for r in rows]


@router.post("", response_model=AccountOut, status_code=status.HTTP_201_CREATED)
def create_account(payload: AccountCreate, user: User = Depends(get_user), db: Session = Depends(get_db)) -> AccountOut:
    acc = Account(user_id=user.id, current_balance=payload.opening_balance, **payload.model_dump())
    db.add(acc)
    db.commit()
    db.refresh(acc)
    return AccountOut.model_validate(acc)


@router.patch("/{account_id}", response_model=AccountOut)
def update_account(
    account_id: str, payload: AccountUpdate, user: User = Depends(get_user), db: Session = Depends(get_db)
) -> AccountOut:
    acc = get_owned(db, Account, account_id, user.id, "Conta")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(acc, field, value)
    recalculate_balances(db, user.id, {acc.id})
    db.commit()
    db.refresh(acc)
    return AccountOut.model_validate(acc)


@router.delete("/{account_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_account(account_id: str, user: User = Depends(get_user), db: Session = Depends(get_db)) -> None:
    """Remove a conta e todos os seus lançamentos (ON DELETE CASCADE)."""
    acc = get_owned(db, Account, account_id, user.id, "Conta")
    db.delete(acc)
    db.commit()


@router.get("/{account_id}/balance-history", response_model=list[AccountBalancePoint])
def balance_history(
    account_id: str,
    start: date | None = Query(default=None),
    end: date | None = Query(default=None),
    user: User = Depends(get_user),
    db: Session = Depends(get_db),
) -> list[AccountBalancePoint]:
    """Saldo ao fim de cada dia com movimento (para sparklines)."""
    acc = get_owned(db, Account, account_id, user.id, "Conta")
    rows = db.execute(
        select(Transaction.occurred_at, Transaction.amount)
        .where(Transaction.account_id == acc.id)
        .order_by(Transaction.occurred_at)
    ).all()
    balance = float(acc.opening_balance)
    points: dict[date, float] = {}
    for day, amount in rows:
        balance = round(balance + amount, 2)
        points[day] = balance
    return [
        AccountBalancePoint(date=d, balance=b)
        for d, b in points.items()
        if (start is None or d >= start) and (end is None or d <= end)
    ]
