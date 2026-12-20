from sqlalchemy.orm import Session

from app.models.domain import User
from app.services.store import ensure_defaults

LOCAL_USER_ID = "00000000-0000-0000-0000-000000000001"
LOCAL_USER_EMAIL = "local@finance.local"


def ensure_user_seeded(db: Session) -> User:
    """Cria o usuário com preferências e categorias padrão na primeira vez. Sem custo depois."""
    user = db.get(User, LOCAL_USER_ID)
    if user is not None:
        return user

    user = User(id=LOCAL_USER_ID, email=LOCAL_USER_EMAIL, full_name="Usuário Local", currency_code="BRL")
    db.add(user)
    db.flush()
    ensure_defaults(db, LOCAL_USER_ID)
    db.refresh(user)
    return user
