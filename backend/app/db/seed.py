from sqlalchemy.orm import Session

from app.core.auth import LOCAL_USER_EMAIL, LOCAL_USER_ID
from app.models.domain import User
from app.services.store import ensure_defaults


def ensure_user_seeded(db: Session, user_id: str = LOCAL_USER_ID, email: str = LOCAL_USER_EMAIL) -> User:
    """Cria o usuário com preferências e categorias padrão na primeira vez. Sem custo depois."""
    user = db.get(User, user_id)
    if user is not None:
        return user

    user = User(id=user_id, email=email, full_name="Usuário Local", currency_code="BRL")
    db.add(user)
    db.flush()
    ensure_defaults(db, user_id)
    db.refresh(user)
    return user
