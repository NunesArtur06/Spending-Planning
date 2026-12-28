from datetime import date

from fastapi import Depends, HTTPException, Request
from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.db.session import get_db
from app.models.domain import User
from app.services.auth import COOKIE_NAME, user_from_token


def get_user(request: Request, db: Session = Depends(get_db)) -> User:
    """Usuário logado (pelo cookie de sessão). Sem sessão válida, 401."""
    user = user_from_token(db, request.cookies.get(COOKIE_NAME), get_settings())
    if user is None:
        raise HTTPException(status_code=401, detail="Faça login para continuar.")
    return user


def get_admin(user: User = Depends(get_user)) -> User:
    if not user.is_admin:
        raise HTTPException(status_code=403, detail="Só a conta administradora pode ver isto.")
    return user


def get_today() -> date:
    """Data de referência devolvida ao site. Sobrescrita nos testes."""
    return date.today()
