from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from app.core.config import get_settings
from app.db.seed import ensure_user_seeded
from app.db.session import get_db, get_engine, get_session_factory
from app.main import create_app
from app.models.domain import Base


@pytest.fixture()
def client(tmp_path: Path, monkeypatch: pytest.MonkeyPatch):
    db_file = tmp_path / "api_finance.db"
    extracts_dir = tmp_path / "extratos"
    extracts_dir.mkdir(parents=True, exist_ok=True)

    monkeypatch.setenv("APP_MODE", "local")
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{db_file.as_posix()}")
    monkeypatch.setenv("LOCAL_EXTRACTS_DIR", str(extracts_dir))
    get_settings.cache_clear()
    get_engine.cache_clear()

    engine = get_engine()
    Base.metadata.create_all(bind=engine)
    SessionLocal = get_session_factory()

    with SessionLocal() as db:
        ensure_user_seeded(db)

    def override_get_db():
        with SessionLocal() as db:
            yield db

    app = create_app()
    app.dependency_overrides[get_db] = override_get_db

    with TestClient(app) as tc:
        yield tc, extracts_dir, SessionLocal

    app.dependency_overrides.clear()
    engine.dispose()
    get_engine.cache_clear()
    get_settings.cache_clear()
