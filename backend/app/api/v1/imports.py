"""
Importação de extratos com análise automática.

1. POST /imports/analyze           envia o arquivo e recebe a prévia (linhas classificadas e configurações sugeridas)
2. POST /imports/{arquivo}/analyze refaz a prévia com as escolhas do usuário (colunas, destino, titular,
                                   configurações recusadas e valores ajustados)
3. POST /imports/{arquivo}/commit  grava tudo de uma vez: lançamentos, contas, cartões, recorrências, aplicações
4. GET  /imports/{importacao}/undo  mostra o que desfazer a importação remove, restaura ou mantém
5. POST /imports/{importacao}/undo  desfaz a importação (ver app/services/undo.py)
"""

import json
from datetime import date
from typing import Any

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from pydantic import BaseModel
from sqlalchemy.orm import Session

from app.api.deps import get_today, get_user
from app.api.v1.files import (
    STATEMENT_EXTS,
    _ext,
    _get_file,
    _out,
    _store_upload,
    _user_dir,
)
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.domain import User
from app.schemas.state import ChangesIn
from app.services import undo
from app.services.importer import analyze, build_changes, now_hm
from app.services.store import apply_changes, load_state

router = APIRouter(tags=["importação"])


class AnalyzeIn(BaseModel):
    opcoes: dict[str, Any] = {}


class CommitIn(BaseModel):
    opcoes: dict[str, Any] = {}
    edicoes: dict[str, dict[str, Any]] = {}


def _public(result: dict) -> dict:
    return {k: v for k, v in result.items() if not k.startswith("_")}


def _run(db: Session, user: User, settings: Settings, file_id: str, opcoes: dict, today: date) -> tuple[dict, dict]:
    row = _get_file(db, user, file_id)
    if _ext(row.name) not in STATEMENT_EXTS:
        raise HTTPException(status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE, detail="Só extratos OFX ou CSV podem ser importados.")
    path = _user_dir(settings, user.id) / row.id
    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="O conteúdo do arquivo não está mais disponível.")
    state = load_state(db, user.id)
    result = analyze(state, path.read_bytes(), row.name, row.id, user.id, opcoes, today)
    return result, {"row": row, "state": state}


@router.post("/imports/analyze")
async def analyze_upload(
    file: UploadFile = File(...),
    opcoes: str = Form("{}"),
    user: User = Depends(get_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    today: date = Depends(get_today),
) -> dict:
    try:
        opts = json.loads(opcoes or "{}")
    except json.JSONDecodeError:
        opts = {}
    row = await _store_upload(file, user, db, settings, STATEMENT_EXTS)
    result, _ = _run(db, user, settings, row.id, opts, today)
    return {"arquivo": _out(row), **_public(result)}


@router.post("/imports/{file_id}/analyze")
def analyze_stored(
    file_id: str,
    body: AnalyzeIn,
    user: User = Depends(get_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    today: date = Depends(get_today),
) -> dict:
    result, extra = _run(db, user, settings, file_id, body.opcoes, today)
    return {"arquivo": _out(extra["row"]), **_public(result)}


@router.post("/imports/{file_id}/commit")
def commit_import(
    file_id: str,
    body: CommitIn,
    user: User = Depends(get_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
    today: date = Depends(get_today),
) -> dict:
    result, extra = _run(db, user, settings, file_id, body.opcoes, today)
    if not result.get("mapeado") or result.get("precisa_alvo"):
        raise HTTPException(status_code=422, detail="Escolha as colunas e o destino do extrato antes de confirmar.")
    changes, resumo = build_changes(extra["state"], result, body.edicoes, today, now_hm(), {"id": file_id})
    imp = changes["upserts"]["imports"][0]
    imp["desfazer"] = True  # o site só mostra o botão Desfazer para importações com diário
    before = undo.snapshot_before(db, user.id, changes)
    apply_changes(db, user.id, ChangesIn(**changes))
    undo.save_journal(db, user.id, imp["id"], {"arq": imp["arq"], "d": imp["d"], "h": imp.get("h", "")}, before)
    return {**resumo, "importacao": imp["id"]}


def _undo_error(exc: undo.UndoError) -> HTTPException:
    return HTTPException(status_code=exc.status, detail=exc.message)


@router.get("/imports/{import_id}/undo")
def undo_preview(import_id: str, user: User = Depends(get_user), db: Session = Depends(get_db)) -> dict:
    """O que desfazer esta importação faria: o que é removido, o que volta ao estado anterior e o que fica."""
    try:
        return undo.public(undo.plan(db, user.id, import_id))
    except undo.UndoError as exc:
        raise _undo_error(exc) from exc


@router.post("/imports/{import_id}/undo")
def undo_import(import_id: str, user: User = Depends(get_user), db: Session = Depends(get_db), today: date = Depends(get_today)) -> dict:
    """Desfaz a importação numa única transação e registra no histórico de atividades."""
    try:
        return undo.apply(db, user.id, import_id, today.isoformat(), now_hm())
    except undo.UndoError as exc:
        raise _undo_error(exc) from exc
