from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db.migrations import run_migrations
from app.db.seed import ensure_user_seeded
from app.db.session import get_db, get_engine, get_session_factory
from app.main import create_app


def _reset_caches() -> None:
    get_settings.cache_clear()
    get_engine.cache_clear()
    get_session_factory.cache_clear()


@pytest.fixture()
def db_session(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    """Sessão num SQLite temporário com o schema das migrações e o usuário local criado."""
    monkeypatch.setenv("APP_MODE", "local")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{(tmp_path / 'unit.db').as_posix()}")
    _reset_caches()
    run_migrations()
    with get_session_factory()() as db:
        ensure_user_seeded(db)
        yield db
    get_engine().dispose()
    _reset_caches()


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "api_finance.db"
    extracts_dir = tmp_path / "extratos"
    extracts_dir.mkdir(parents=True, exist_ok=True)

    monkeypatch.setenv("APP_MODE", "local")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file.as_posix()}")
    monkeypatch.setenv("LOCAL_EXTRACTS_DIR", str(extracts_dir))
    _reset_caches()

    SessionLocal = get_session_factory()
    app = create_app()

    def override_get_db():
        with SessionLocal() as db:
            yield db

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as tc:
        yield tc, extracts_dir, SessionLocal

    app.dependency_overrides.clear()
    get_engine().dispose()
    _reset_caches()
