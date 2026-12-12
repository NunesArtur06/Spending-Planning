from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_owned, get_user
from app.db.session import get_db
from app.models.domain import Category, User
from app.schemas.finance import CategoryCreate, CategoryOut, CategoryUpdate

router = APIRouter(prefix="/categories", tags=["categories"])


@router.get("", response_model=list[CategoryOut])
def list_categories(user: User = Depends(get_user), db: Session = Depends(get_db)) -> list[CategoryOut]:
    rows = db.scalars(select(Category).where(Category.user_id == user.id).order_by(Category.name)).all()
    return [CategoryOut.model_validate(r) for r in rows]


@router.post("", response_model=CategoryOut, status_code=status.HTTP_201_CREATED)
def create_category(payload: CategoryCreate, user: User = Depends(get_user), db: Session = Depends(get_db)) -> CategoryOut:
    cat = Category(user_id=user.id, is_system=False, **payload.model_dump())
    db.add(cat)
    db.commit()
    db.refresh(cat)
    return CategoryOut.model_validate(cat)


@router.patch("/{category_id}", response_model=CategoryOut)
def update_category(
    category_id: str, payload: CategoryUpdate, user: User = Depends(get_user), db: Session = Depends(get_db)
) -> CategoryOut:
    cat = get_owned(db, Category, category_id, user.id, "Categoria")
    for field, value in payload.model_dump(exclude_unset=True).items():
        setattr(cat, field, value)
    db.commit()
    db.refresh(cat)
    return CategoryOut.model_validate(cat)


@router.delete("/{category_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_category(category_id: str, user: User = Depends(get_user), db: Session = Depends(get_db)) -> None:
    """Lançamentos e regras da categoria ficam sem categoria (ON DELETE SET NULL)."""
    cat = get_owned(db, Category, category_id, user.id, "Categoria")
    db.delete(cat)
    db.commit()
