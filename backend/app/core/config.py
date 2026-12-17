from functools import lru_cache
from pathlib import Path
from typing import Literal

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]
PROJECT_ROOT = BACKEND_DIR.parent


def _resolve(raw: str) -> Path:
    p = Path(raw)
    return p if p.is_absolute() else (BACKEND_DIR / p).resolve()


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(BACKEND_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    app_name: str = "Finance Controller API"
    app_version: str = "2.0.0"
    app_mode: Literal["local", "cloud"] = "local"
    database_url: str = "sqlite:///../data/finance.db"
    files_dir: str = "../data/arquivos"
    web_dir: str = "../web"
    max_upload_mb: int = 10
    cors_origins: str = ""
    supabase_jwt_secret: str = "change-me-in-cloud-mode"
    supabase_jwt_algorithm: str = "HS256"

    @property
    def resolved_database_url(self) -> str:
        """Resolve relative SQLite paths reliably against backend directory."""
        if self.database_url.startswith("sqlite:///"):
            raw_path = self.database_url.removeprefix("sqlite:///")
            if raw_path != ":memory:" and not Path(raw_path).is_absolute():
                abs_path = (BACKEND_DIR / raw_path).resolve()
                abs_path.parent.mkdir(parents=True, exist_ok=True)
                return f"sqlite:///{abs_path.as_posix()}"
        return self.database_url

    @property
    def resolved_files_dir(self) -> Path:
        return _resolve(self.files_dir)

    @property
    def resolved_web_dir(self) -> Path:
        return _resolve(self.web_dir)

    def validate_for_runtime(self) -> None:
        """Falha cedo em configurações inseguras do modo nuvem."""
        if self.app_mode == "cloud":
            if self.supabase_jwt_secret in {"", "change-me-in-cloud-mode"} or len(self.supabase_jwt_secret) < 32:
                raise RuntimeError("APP_MODE=cloud exige SUPABASE_JWT_SECRET com pelo menos 32 caracteres.")

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip() for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
