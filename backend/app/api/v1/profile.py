from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.api.deps import get_user
from app.db.session import get_db
from app.models.domain import User
from app.schemas.finance import ProfileOut, ProfileUpdate

router = APIRouter(prefix="/profile", tags=["profile"])


@router.get("", response_model=ProfileOut)
def get_profile(user: User = Depends(get_user)) -> ProfileOut:
    return ProfileOut.model_validate(user)


@router.put("", response_model=ProfileOut)
def update_profile(payload: ProfileUpdate, user: User = Depends(get_user), db: Session = Depends(get_db)) -> ProfileOut:
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(user, field, value)
    db.commit()
    db.refresh(user)
    return ProfileOut.model_validate(user)
