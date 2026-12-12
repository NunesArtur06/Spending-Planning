from datetime import date
from typing import TypeVar

from fastapi import Depends, HTTPException, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import CurrentUser, get_current_user
from app.db.seed import ensure_user_seeded
from app.db.session import get_db
from app.models.domain import User

M = TypeVar("M")


def get_user(current_user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)) -> User:
    """Usuário autenticado, garantindo que existe no banco (seed na primeira requisição)."""
    return ensure_user_seeded(db, current_user.id, current_user.email)


def get_owned(db: Session, model: type[M], obj_id: str | None, user_id: str, label: str) -> M:
    """Busca um registro do usuário ou responde 404. Nunca vaza registros de outro usuário."""
    obj = db.scalar(select(model).where(model.id == obj_id, model.user_id == user_id)) if obj_id else None  # type: ignore[attr-defined]
    if obj is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail=f"{label} não encontrado(a).")
    return obj


def ensure_owned_optional(db: Session, model: type, obj_id: str | None, user_id: str, label: str) -> None:
    """Valida FKs opcionais vindas do cliente (ex.: target_category_id)."""
    if obj_id:
        get_owned(db, model, obj_id, user_id, label)


def get_today() -> date:
    """Data de referência para cálculos (burn rate). Sobrescrita nos testes."""
    return date.today()
