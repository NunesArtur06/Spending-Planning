from datetime import date

from fastapi import Depends
from sqlalchemy.orm import Session

from app.db.seed import ensure_user_seeded
from app.db.session import get_db
from app.models.domain import User


def get_user(db: Session = Depends(get_db)) -> User:
    """Usuário do app (um só, sem login), garantindo que existe no banco."""
    return ensure_user_seeded(db)


def get_today() -> date:
    """Data de referência devolvida ao site. Sobrescrita nos testes."""
    return date.today()
