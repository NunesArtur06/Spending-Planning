from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import CurrentUser, get_current_user
from app.db.seed import ensure_user_seeded
from app.db.session import get_db
from app.models.domain import Account
from app.schemas.finance import AccountCreate, AccountOut, AccountUpdate

router = APIRouter(prefix="/accounts", tags=["accounts"])


@router.get("", response_model=list[AccountOut])
def list_accounts(
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[AccountOut]:
    rows = db.scalars(
        select(Account).where(Account.user_id == current_user.id).order_by(Account.name)
    ).all()
    return [AccountOut.model_validate(r) for r in rows]


@router.post("", response_model=AccountOut, status_code=status.HTTP_201_CREATED)
def create_account(
    payload: AccountCreate,
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AccountOut:
    ensure_user_seeded(db, current_user.id, current_user.email)
    acc = Account(user_id=current_user.id, **payload.model_dump())
    db.add(acc)
    db.commit()
    db.refresh(acc)
    return AccountOut.model_validate(acc)


@router.patch("/{account_id}", response_model=AccountOut)
def update_account(
    account_id: str,
    payload: AccountUpdate,
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> AccountOut:
    acc = db.scalar(
        select(Account).where(Account.id == account_id, Account.user_id == current_user.id)
    )
    if acc is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(acc, field, value)
    db.commit()
    db.refresh(acc)
    return AccountOut.model_validate(acc)
