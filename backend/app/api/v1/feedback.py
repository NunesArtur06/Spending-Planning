"""Feedback enviado de dentro do app. Quem administra lê todos; cada pessoa vê os seus."""

import json

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_admin, get_user
from app.db.session import get_db
from app.models.domain import Feedback, User

router = APIRouter(prefix="/feedback", tags=["feedback"])
TIPOS = {"problema", "sugestao", "elogio", "duvida"}


class FeedbackIn(BaseModel):
    tipo: str = Field(default="sugestao", max_length=20)
    texto: str = Field(min_length=1, max_length=5000)
    tela: str = Field(default="", max_length=120)
    contexto: dict = Field(default_factory=dict)


class FeedbackPatch(BaseModel):
    lido: bool


def _out(f: Feedback, user: User | None = None) -> dict:
    out = {"id": f.id, "data": f.created_at.isoformat(), "tipo": f.tipo, "texto": f.texto, "tela": f.tela, "contexto": json.loads(f.contexto or "{}"), "lido": f.lido}
    if user is not None:
        out["autor"] = {"nome": user.full_name, "email": user.email}
    return out


@router.post("")
def send_feedback(body: FeedbackIn, user: User = Depends(get_user), db: Session = Depends(get_db)) -> dict:
    texto = body.texto.strip()
    if not texto:
        raise HTTPException(status_code=422, detail="Escreva o seu comentário.")
    ctx = json.dumps(body.contexto, ensure_ascii=False)[:4000]
    f = Feedback(user_id=user.id, tipo=body.tipo if body.tipo in TIPOS else "sugestao", texto=texto, tela=body.tela.strip(), contexto=ctx)
    db.add(f)
    db.commit()
    return _out(f)


@router.get("")
def list_feedback(_: User = Depends(get_admin), db: Session = Depends(get_db)) -> list[dict]:
    rows = db.execute(select(Feedback, User).join(User, User.id == Feedback.user_id).order_by(Feedback.created_at.desc())).all()
    return [_out(f, u) for f, u in rows]


@router.patch("/{feedback_id}")
def mark_feedback(feedback_id: str, body: FeedbackPatch, _: User = Depends(get_admin), db: Session = Depends(get_db)) -> dict:
    f = db.get(Feedback, feedback_id)
    if f is None:
        raise HTTPException(status_code=404, detail="Feedback não encontrado.")
    f.lido = body.lido
    db.commit()
    return _out(f)
