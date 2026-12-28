"""
Recorrências de Contas a pagar: encontrar séries duplicadas e juntá-las.

Criar, editar, pausar e encerrar séries usa a gravação comum do site (POST /changes, coleção `series`).
"""

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_user
from app.db.session import get_db
from app.models.domain import User
from app.schemas.state import ChangesIn, Id
from app.services import series_dedupe as svc
from app.services.store import apply_changes, load_state

router = APIRouter(tags=["recorrências"])


class MergeIn(BaseModel):
    manter: Id
    juntar: list[Id] = Field(min_length=1)


@router.get("/series/duplicates")
def series_duplicates(user: User = Depends(get_user), db: Session = Depends(get_db)) -> dict:
    """Grupos de séries que parecem a mesma conta recorrente (mesmo estabelecimento, valor e origem)."""
    return {"grupos": svc.find_duplicates(load_state(db, user.id))}


@router.post("/series/merge")
def merge_series(body: MergeIn, user: User = Depends(get_user), db: Session = Depends(get_db)) -> dict:
    """Junta as séries `juntar` em `manter`, levando junto os pagamentos ligados e as alterações de ocorrências."""
    try:
        changes, resumo = svc.merge(load_state(db, user.id), body.manter, body.juntar)
    except svc.MergeError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from exc
    apply_changes(db, user.id, ChangesIn(**changes))
    return resumo
