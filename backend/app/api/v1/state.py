import json
from datetime import date

from fastapi import APIRouter, Depends, Response
from sqlalchemy.orm import Session

from app.api.deps import get_today, get_user
from app.api.v1.files import delete_all_files
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.domain import User
from app.schemas.state import ChangesIn, StateIn
from app.services import store

router = APIRouter(tags=["estado"])

BACKUP_FORMAT = "finance-controller/backup@2"


@router.get("/state")
def get_state(
    user: User = Depends(get_user),
    db: Session = Depends(get_db),
    today: date = Depends(get_today),
    settings: Settings = Depends(get_settings),
) -> dict:
    """Tudo o que o site precisa para abrir: preferências e todas as coleções do usuário."""
    state = store.load_state(db, user.id)
    state["meta"] = {"today": today.isoformat(), "mode": settings.app_mode, "version": settings.app_version}
    return state


@router.post("/changes")
def post_changes(changes: ChangesIn, user: User = Depends(get_user), db: Session = Depends(get_db)) -> dict:
    """Grava alterações incrementais (inclusões, edições e exclusões) numa única transação."""
    return {"ok": True, **store.apply_changes(db, user.id, changes)}


@router.put("/state")
def put_state(state: StateIn, user: User = Depends(get_user), db: Session = Depends(get_db)) -> dict:
    """Substitui todos os registros: dados de exemplo ou restauração de um backup."""
    return {"ok": True, **store.replace_state(db, user.id, state)}


@router.delete("/state")
def delete_state(
    user: User = Depends(get_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    """Apaga todos os registros e arquivos do usuário e recria as categorias padrão."""
    delete_all_files(db, user.id, settings)
    store.clear_state(db, user.id)
    return {"ok": True}


@router.get("/export")
def export_state(user: User = Depends(get_user), db: Session = Depends(get_db), today: date = Depends(get_today)) -> Response:
    """Backup completo em JSON (os arquivos enviados não entram; só a referência a eles)."""
    payload = {"formato": BACKUP_FORMAT, "geradoEm": today.isoformat(), **store.load_state(db, user.id)}
    body = json.dumps(payload, ensure_ascii=False, indent=1)
    return Response(
        content=body,
        media_type="application/json",
        headers={"Content-Disposition": f'attachment; filename="financas-backup-{today.isoformat()}.json"'},
    )
