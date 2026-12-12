"""Aplica as migrações Alembic na inicialização (substitui o antigo create_all)."""

from alembic.config import Config
from sqlalchemy import inspect

from alembic import command
from app.core.config import BACKEND_DIR, get_settings
from app.db.session import get_engine


def _alembic_config() -> Config:
    cfg = Config(str(BACKEND_DIR / "alembic.ini"))
    cfg.set_main_option("script_location", str(BACKEND_DIR / "alembic"))
    cfg.set_main_option("sqlalchemy.url", get_settings().resolved_database_url)
    return cfg


def run_migrations() -> None:
    engine = get_engine()
    tables = set(inspect(engine).get_table_names())
    if tables and "alembic_version" not in tables:
        raise RuntimeError(
            "O banco de dados foi criado por uma versão antiga sem migrações. "
            "Apague data/finance.db (ou faça backup JSON antes) e reinicie o backend."
        )
    with engine.begin() as connection:
        cfg = _alembic_config()
        cfg.attributes["connection"] = connection
        command.upgrade(cfg, "head")
