import re

from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import ensure_owned_optional, get_owned, get_user
from app.db.session import get_db
from app.models.domain import CategorizationRule, Category, Transaction, User
from app.schemas.finance import (
    RuleCreate,
    RuleFromTransaction,
    RuleOut,
    RuleReapplyResponse,
    RuleTestRequest,
    RuleTestResponse,
    RuleUpdate,
    TransactionOut,
)
from app.services.rule_engine import RuleEngineService, RuleTarget

router = APIRouter(prefix="/rules", tags=["rules"])
rule_engine = RuleEngineService()

# Prefixos que os bancos colocam antes do nome do estabelecimento e que não servem como regra.
_NOISE_PREFIXES = re.compile(
    r"^(compra (no )?(cart[aã]o|d[eé]bito|cr[eé]dito)( de (d[eé]bito|cr[eé]dito))?\s*-?\s*"
    r"|pix (enviado|recebido)\s*-?\s*"
    r"|pagamento\s*-?\s*"
    r"|transfer[eê]ncia (enviada|recebida)( pelo pix)?\s*-?\s*)",
    re.IGNORECASE,
)


def _validate(db: Session, user_id: str, field: str | None, op: str | None, value: str | None, category_id: str | None) -> None:
    ensure_owned_optional(db, Category, category_id, user_id, "Categoria")
    if op == "regex" and value:
        try:
            re.compile(value)
        except re.error as exc:
            raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Regex inválida: {exc}") from exc
    if field == "amount" and op not in (None, "equals", "gt", "lt"):
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Para valor use equals, gt ou lt.")


@router.get("", response_model=list[RuleOut])
def list_rules(user: User = Depends(get_user), db: Session = Depends(get_db)) -> list[RuleOut]:
    rows = db.scalars(
        select(CategorizationRule).where(CategorizationRule.user_id == user.id).order_by(CategorizationRule.priority)
    ).all()
    return [RuleOut.model_validate(r) for r in rows]


@router.post("", response_model=RuleOut, status_code=status.HTTP_201_CREATED)
def create_rule(payload: RuleCreate, user: User = Depends(get_user), db: Session = Depends(get_db)) -> RuleOut:
    _validate(db, user.id, payload.match_field, payload.match_operator, payload.match_value, payload.target_category_id)
    rule = CategorizationRule(user_id=user.id, **payload.model_dump(exclude={"apply_retroactively"}))
    db.add(rule)
    db.flush()
    if payload.apply_retroactively:
        rule_engine.reapply_all(db, user.id)
    db.commit()
    db.refresh(rule)
    return RuleOut.model_validate(rule)


@router.post("/from-transaction", response_model=RuleOut, status_code=status.HTTP_201_CREATED)
def create_rule_from_transaction(
    payload: RuleFromTransaction, user: User = Depends(get_user), db: Session = Depends(get_db)
) -> RuleOut:
    """Regra em 1 clique: 'contém <estabelecimento>' a partir de um lançamento existente."""
    tx = get_owned(db, Transaction, payload.transaction_id, user.id, "Lançamento")
    value = (payload.match_value or _NOISE_PREFIXES.sub("", tx.clean_description)).strip()[:255]
    if not value:
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Não foi possível extrair um texto da descrição.")
    _validate(db, user.id, "description", "contains", value, payload.target_category_id)
    next_priority = (db.scalar(select(func.max(CategorizationRule.priority)).where(CategorizationRule.user_id == user.id)) or 0) + 10
    rule = CategorizationRule(
        user_id=user.id,
        name=value[:120],
        priority=next_priority,
        match_field="description",
        match_operator="contains",
        match_value=value,
        target_category_id=payload.target_category_id,
        target_kind=payload.target_kind,
    )
    db.add(rule)
    db.flush()
    # O lançamento de origem segue a regra mesmo se tiver sido editado à mão.
    tx.is_manual = False
    rule_engine.reapply_all(db, user.id)
    db.commit()
    db.refresh(rule)
    return RuleOut.model_validate(rule)


@router.patch("/{rule_id}", response_model=RuleOut)
def update_rule(rule_id: str, payload: RuleUpdate, user: User = Depends(get_user), db: Session = Depends(get_db)) -> RuleOut:
    rule = get_owned(db, CategorizationRule, rule_id, user.id, "Regra")
    updates = payload.model_dump(exclude_unset=True, exclude={"apply_retroactively"})
    _validate(
        db,
        user.id,
        updates.get("match_field", rule.match_field),
        updates.get("match_operator", rule.match_operator),
        updates.get("match_value", rule.match_value),
        updates.get("target_category_id"),
    )
    for field, value in updates.items():
        setattr(rule, field, value)
    db.flush()
    if payload.apply_retroactively:
        rule_engine.reapply_all(db, user.id)
    db.commit()
    db.refresh(rule)
    return RuleOut.model_validate(rule)


@router.delete("/{rule_id}", status_code=status.HTTP_204_NO_CONTENT)
def delete_rule(rule_id: str, user: User = Depends(get_user), db: Session = Depends(get_db)) -> None:
    rule = get_owned(db, CategorizationRule, rule_id, user.id, "Regra")
    db.delete(rule)
    db.flush()
    rule_engine.reapply_all(db, user.id)
    db.commit()


@router.post("/reapply", response_model=RuleReapplyResponse)
def reapply_rules(user: User = Depends(get_user), db: Session = Depends(get_db)) -> RuleReapplyResponse:
    changed = rule_engine.reapply_all(db, user.id)
    db.commit()
    return RuleReapplyResponse(changed_count=changed)


@router.post("/test", response_model=RuleTestResponse)
def test_rule(payload: RuleTestRequest, user: User = Depends(get_user), db: Session = Depends(get_db)) -> RuleTestResponse:
    _validate(db, user.id, payload.match_field, payload.match_operator, payload.match_value, None)
    temp_rule = CategorizationRule(
        id="preview",
        user_id=user.id,
        priority=1,
        match_field=payload.match_field,
        match_operator=payload.match_operator,
        match_value=payload.match_value,
        target_kind="expense",
    )
    txs = db.scalars(
        select(Transaction).where(Transaction.user_id == user.id).order_by(Transaction.occurred_at.desc())
    ).all()
    matched = [
        tx
        for tx in txs
        if rule_engine.matches(
            temp_rule, RuleTarget(description=tx.clean_description, amount=tx.amount, account_id=tx.account_id)
        )
    ]
    return RuleTestResponse(
        matched_count=len(matched), matched_transactions=[TransactionOut.model_validate(t) for t in matched[:100]]
    )
