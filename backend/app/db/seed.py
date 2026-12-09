from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import LOCAL_USER_EMAIL, LOCAL_USER_ID
from app.models.domain import Category, User

DEFAULT_CATEGORIES = [
    {"name": "Alimentação", "icon_name": "Utensils", "color": "#404040", "monthly_limit": 250.0, "is_system": True},
    {"name": "Transporte", "icon_name": "Car", "color": "#525252", "monthly_limit": 100.0, "is_system": True},
    {"name": "Assinaturas", "icon_name": "Repeat", "color": "#737373", "monthly_limit": 60.0, "is_system": True},
    {"name": "Lazer", "icon_name": "Sparkles", "color": "#171717", "monthly_limit": 120.0, "is_system": True},
    {"name": "Moradia", "icon_name": "Home", "color": "#0a0a0a", "monthly_limit": 0.0, "is_system": True},
    {"name": "Saúde", "icon_name": "HeartPulse", "color": "#404040", "monthly_limit": 0.0, "is_system": True},
    {"name": "Obrigações & Dízimo", "icon_name": "Landmark", "color": "#0a0a0a", "monthly_limit": 0.0, "is_system": True},
]


def ensure_user_seeded(db: Session, user_id: str = LOCAL_USER_ID, email: str = LOCAL_USER_EMAIL) -> User:
    user = db.get(User, user_id)
    if user is None:
        user = User(
            id=user_id,
            email=email,
            full_name="Usuário Local",
            cpf_partial=None,
            currency_code="BRL",
            privacy_mode_default=False,
            onboarding_completed=False,
        )
        db.add(user)
        db.flush()

    existing_cats = db.scalars(select(Category).where(Category.user_id == user_id)).all()
    if not existing_cats:
        for cat in DEFAULT_CATEGORIES:
            db.add(Category(user_id=user_id, **cat))
        db.flush()

    db.commit()
    db.refresh(user)
    return user
