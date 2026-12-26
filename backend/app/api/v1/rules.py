"""
Regras de categoria: testar uma regra, aplicá-la aos lançamentos que já existem e desfazer a última aplicação.

Criar, editar, excluir, ativar e reordenar regras usa a gravação comum do site (POST /changes, coleção `rules`):
a ordem é o campo `ordem` de cada regra.
"""

from datetime import date
from typing import Any

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, ValidationError
from sqlalchemy.orm import Session

from app.api.deps import get_today, get_user
from app.db.session import get_db
from app.models.domain import User
from app.schemas.state import ChangesIn, Rule
from app.services import rules as svc
from app.services.importer import now_hm
from app.services.store import apply_changes, load_state

router = APIRouter(tags=["regras"])


class TestIn(BaseModel):
    regra: dict[str, Any]
    incluir_manuais: bool = True


class ApplyIn(BaseModel):
    incluir_manuais: bool = False
    ids: list[str] | None = None


def _rule(state: dict, rule_id: str) -> dict:
    rule = next((r for r in state["collections"].get("rules", []) if r["id"] == rule_id), None)
    if rule is None:
        raise HTTPException(status_code=404, detail="Regra não encontrada. Salve a regra antes de aplicá-la.")
    return rule


@router.post("/rules/test")
def test_rule(body: TestIn, user: User = Depends(get_user), db: Session = Depends(get_db)) -> dict:
    """Quais lançamentos existentes a regra pegaria e o que mudaria, sem alterar nada."""
    try:
        rule = Rule.model_validate({"id": "teste", **body.regra}).model_dump()
    except ValidationError as exc:
        msg = "; ".join(e.get("msg", "").removeprefix("Value error, ") for e in exc.errors()[:2])
        raise HTTPException(status_code=422, detail=f"Regra incompleta: {msg}.") from exc
    rule["ativo"] = True
    return svc.plan(load_state(db, user.id), rule, body.incluir_manuais)


@router.post("/rules/{rule_id}/apply")
def apply_rule(rule_id: str, body: ApplyIn, user: User = Depends(get_user), db: Session = Depends(get_db),
               today: date = Depends(get_today)) -> dict:
    """Aplica a regra aos lançamentos que já existem (todos os que mudam, ou só os ids escolhidos)."""
    state = load_state(db, user.id)
    rule = {**_rule(state, rule_id), "ativo": True}
    changes, resumo = svc.apply(state, rule, body.incluir_manuais, body.ids, today, now_hm())
    if changes["upserts"]:
        changes["upserts"]["rules"] = [{**r, "ativo": _rule(state, rule_id).get("ativo", True)} for r in changes["upserts"]["rules"]]
        apply_changes(db, user.id, ChangesIn(**changes))
    return resumo


@router.post("/rules/{rule_id}/undo")
def undo_rule(rule_id: str, user: User = Depends(get_user), db: Session = Depends(get_db), today: date = Depends(get_today)) -> dict:
    """Desfaz a última aplicação da regra aos lançamentos existentes."""
    state = load_state(db, user.id)
    rule = _rule(state, rule_id)
    if not rule.get("ultima"):
        raise HTTPException(status_code=422, detail="Esta regra não tem aplicação para desfazer.")
    changes, resumo = svc.undo(state, rule, today, now_hm())
    apply_changes(db, user.id, ChangesIn(**changes))
    return resumo
