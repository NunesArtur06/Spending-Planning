from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

BACKEND_DIR = Path(__file__).resolve().parents[2]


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
    database_url: str = "sqlite:///../data/finance.db"
    files_dir: str = "../data/arquivos"
    web_dir: str = "../web"
    max_upload_mb: int = 10

    # Login
    # Códigos de convite separados por vírgula. Sem nenhum, só a primeira conta pode ser criada.
    invite_codes: str = ""
    # Cookie só por HTTPS: ligar em produção (o Fly.io serve tudo por HTTPS).
    secure_cookies: bool = False
    session_days: int = 30

    # Faixa no topo do site, ex.: "Versão de testes". Vazio = sem faixa.
    app_banner: str = ""

    # Backup diário do banco SQLite (só funciona com SQLite). Vazio = desligado.
    backup_dir: str = ""
    backup_keep: int = 7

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

    @property
    def invite_code_list(self) -> list[str]:
        return [c.strip() for c in self.invite_codes.split(",") if c.strip()]

    @property
    def resolved_backup_dir(self) -> Path | None:
        return _resolve(self.backup_dir) if self.backup_dir.strip() else None


@lru_cache
def get_settings() -> Settings:
    return Settings()
