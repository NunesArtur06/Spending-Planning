from datetime import date

from fastapi import Depends
from sqlalchemy.orm import Session

from app.core.auth import CurrentUser, get_current_user
from app.db.seed import ensure_user_seeded
from app.db.session import get_db
from app.models.domain import User


def get_user(current_user: CurrentUser = Depends(get_current_user), db: Session = Depends(get_db)) -> User:
    """Usuário autenticado, garantindo que existe no banco (seed na primeira requisição)."""
    return ensure_user_seeded(db, current_user.id, current_user.email)


def get_today() -> date:
    """Data de referência devolvida ao site. Sobrescrita nos testes."""
    return date.today()
