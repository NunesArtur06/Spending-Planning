"""
Backup diário do banco SQLite, feito pelo próprio app.

Usa a API de backup do SQLite, que copia o banco de forma consistente mesmo com o app em uso.
Guarda um arquivo por dia (finance-AAAA-MM-DD.db) e apaga os mais antigos além de BACKUP_KEEP.
Os arquivos enviados (extratos, comprovantes) não entram: eles nunca mudam depois de enviados.
"""

import logging
import sqlite3
import threading
from datetime import date
from pathlib import Path

from app.core.config import Settings

logger = logging.getLogger("finance.backup")


def _db_path(settings: Settings) -> Path | None:
    url = settings.resolved_database_url
    if not url.startswith("sqlite:///") or url.endswith(":memory:"):
        return None
    return Path(url.removeprefix("sqlite:///"))


def backup_now(settings: Settings, today: date | None = None) -> Path | None:
    target_dir, src = settings.resolved_backup_dir, _db_path(settings)
    if target_dir is None or src is None or not src.is_file():
        return None
    target_dir.mkdir(parents=True, exist_ok=True)
    dest = target_dir / f"finance-{(today or date.today()).isoformat()}.db"
    if dest.exists():
        return dest
    tmp = dest.with_suffix(".tmp")
    with sqlite3.connect(src) as source, sqlite3.connect(tmp) as out:
        source.backup(out)
    tmp.replace(dest)
    for old in sorted(target_dir.glob("finance-*.db"))[: -max(1, settings.backup_keep)]:
        old.unlink(missing_ok=True)
    logger.info("Backup do banco salvo em %s", dest)
    return dest


def start_daily_backup(settings: Settings) -> threading.Event | None:
    """Roda um backup agora e confere de 6 em 6 horas se o do dia já foi feito."""
    if settings.resolved_backup_dir is None or _db_path(settings) is None:
        return None
    stop = threading.Event()

    def loop() -> None:
        while not stop.is_set():
            try:
                backup_now(settings)
            except Exception:  # um backup que falha não pode derrubar o app
                logger.exception("Falha no backup diário")
            stop.wait(6 * 3600)

    threading.Thread(target=loop, name="backup-diario", daemon=True).start()
    return stop
