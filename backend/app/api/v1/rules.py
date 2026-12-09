from fastapi import APIRouter, Depends, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import CurrentUser, get_current_user
from app.db.seed import ensure_user_seeded
from app.db.session import get_db
from app.models.domain import CategorizationRule, Transaction
from app.schemas.finance import (
    RuleCreate,
    RuleOut,
    RuleTestRequest,
    RuleTestResponse,
    TransactionOut,
)
from app.services.rule_engine import RuleEngineService, RuleTarget

router = APIRouter(prefix="/rules", tags=["rules"])
rule_engine = RuleEngineService()


@router.get("", response_model=list[RuleOut])
def list_rules(
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> list[RuleOut]:
    rows = db.scalars(
        select(CategorizationRule)
        .where(CategorizationRule.user_id == current_user.id)
        .order_by(CategorizationRule.priority.asc())
    ).all()
    return [RuleOut.model_validate(r) for r in rows]


@router.post("", response_model=RuleOut, status_code=status.HTTP_201_CREATED)
def create_rule(
    payload: RuleCreate,
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RuleOut:
    ensure_user_seeded(db, current_user.id, current_user.email)
    rule = CategorizationRule(
        user_id=current_user.id,
        priority=payload.priority,
        match_field=payload.match_field,
        match_operator=payload.match_operator,
        match_value=payload.match_value,
        target_category_id=payload.target_category_id,
        target_kind=payload.target_kind,
    )
    db.add(rule)
    db.flush()

    if payload.apply_retroactively:
        txs = db.scalars(
            select(Transaction).where(Transaction.user_id == current_user.id)
        ).all()
        for tx in txs:
            if tx.kind == "internal_transfer":
                continue
            target = RuleTarget(
                description=tx.clean_description,
                amount=tx.amount,
                account_id=tx.account_id,
            )
            if rule_engine.matches(rule, target):
                tx.kind = rule.target_kind
                tx.category_id = rule.target_category_id if rule.target_kind == "expense" else None
                tx.applied_rule_id = rule.id

    db.commit()
    db.refresh(rule)
    return RuleOut.model_validate(rule)


@router.post("/test", response_model=RuleTestResponse)
def test_rule(
    payload: RuleTestRequest,
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> RuleTestResponse:
    temp_rule = CategorizationRule(
        id="preview",
        user_id=current_user.id,
        priority=1,
        match_field=payload.match_field,
        match_operator=payload.match_operator,
        match_value=payload.match_value,
        target_category_id=None,
        target_kind="expense",
    )
    txs = db.scalars(
        select(Transaction)
        .where(Transaction.user_id == current_user.id)
        .order_by(Transaction.occurred_at.desc())
    ).all()
    matched = [
        tx
        for tx in txs
        if rule_engine.matches(
            temp_rule,
            RuleTarget(description=tx.clean_description, amount=tx.amount, account_id=tx.account_id),
        )
    ]
    return RuleTestResponse(
        matched_count=len(matched),
        matched_transactions=[TransactionOut.model_validate(t) for t in matched],
    )
