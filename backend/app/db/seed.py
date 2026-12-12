from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import LOCAL_USER_EMAIL, LOCAL_USER_ID
from app.models.domain import Category, User

DEFAULT_CATEGORIES = [
    {"name": "Alimentação", "icon_name": "Utensils", "color": "#F97316", "monthly_limit": 0.0},
    {"name": "Transporte", "icon_name": "Car", "color": "#3B82F6", "monthly_limit": 0.0},
    {"name": "Assinaturas", "icon_name": "Repeat", "color": "#8B5CF6", "monthly_limit": 0.0},
    {"name": "Lazer", "icon_name": "Sparkles", "color": "#EC4899", "monthly_limit": 0.0},
    {"name": "Moradia", "icon_name": "Home", "color": "#003366", "monthly_limit": 0.0},
    {"name": "Saúde", "icon_name": "HeartPulse", "color": "#14B8A6", "monthly_limit": 0.0},
    {"name": "Educação", "icon_name": "GraduationCap", "color": "#0EA5E9", "monthly_limit": 0.0},
    {"name": "Compras", "icon_name": "ShoppingBag", "color": "#EAB308", "monthly_limit": 0.0},
    {"name": "Obrigações & Dízimo", "icon_name": "Landmark", "color": "#64748B", "monthly_limit": 0.0},
]


def ensure_user_seeded(db: Session, user_id: str = LOCAL_USER_ID, email: str = LOCAL_USER_EMAIL) -> User:
    """Cria o usuário e as categorias padrão na primeira vez. Barato quando já existe (sem commit)."""
    user = db.get(User, user_id)
    if user is not None:
        return user

    user = User(id=user_id, email=email, full_name="Usuário Local", currency_code="BRL")
    db.add(user)
    db.flush()
    has_cats = db.scalar(select(Category.id).where(Category.user_id == user_id).limit(1))
    if not has_cats:
        for cat in DEFAULT_CATEGORIES:
            db.add(Category(user_id=user_id, is_system=True, **cat))
    db.commit()
    db.refresh(user)
    return user
