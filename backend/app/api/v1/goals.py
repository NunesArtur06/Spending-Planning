from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import ensure_owned_optional, get_owned, get_user
from app.db.session import get_db
from app.models.domain import Account, Goal, User
from app.schemas.finance import GoalCreate, GoalOut, GoalUpdate

router = APIRouter(prefix="/goals", tags=["goals"])


@router.get("", response_model=list[GoalOut])
def list_goals(user: User = Depends(get_user), db: Session = Depends(get_db)) -> list[GoalOut]:
    rows = db.scalars(select(Goal).where(Goal.user_id == user.id).order_by(Goal.name)).all()
    return [GoalOut.model_validate(r) for r in rows]


@router.post("", response_model=GoalOut, status_code=status.HTTP_201_CREATED)
def create_goal(payload: GoalCreate, user: User = Depends(get_user), db: Session = Depends(get_db)) -> GoalOut:
    ensure_owned_optional(db, Account, payload.account_id, user.id, "Conta")
    goal = Goal(user_id=user.id, **payload.model_dump())
    db.add(goal)
    db.commit()
    db.refresh(goal)
    return GoalOut.model_validate(goal)


@router.patch("/{goal_id}", response_model=GoalOut)
def update_goal(goal_id: str, payload: GoalUpdate, user: User = Depends(get_user), db: Session = Depends(get_db)) -> GoalOut:
    goal = get_owned(db, Goal, goal_id, user.id, "Meta")
    updates = payload.model_dump(exclude_unset=True)
    ensure_owned_optional(db, Account, updates.get("account_id"), user.id, "Conta")
    for field, value in updates.items():
        setattr(goal, field, value)
    db.commit()
    db.refresh(goal)
    return GoalOut.model_validate(goal)


@router.delete("/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_goal(goal_id: str, user: User = Depends(get_user), db: Session = Depends(get_db)) -> None:
    db.delete(get_owned(db, Goal, goal_id, user.id, "Meta"))
    db.commit()
