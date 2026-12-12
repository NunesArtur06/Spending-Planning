import re
from dataclasses import dataclass

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.domain import CategorizationRule, Transaction
from app.services.parsers.base import normalize_text


@dataclass(frozen=True)
class RuleTarget:
    description: str
    amount: float
    account_id: str


@dataclass(frozen=True)
class RuleEvaluation:
    matched: bool
    category_id: str | None = None
    kind: str | None = None
    applied_rule_id: str | None = None


def _to_float(value: str) -> float | None:
    s = value.strip().replace("R$", "").replace(" ", "")
    if "," in s:
        s = s.replace(".", "").replace(",", ".")
    try:
        return float(s)
    except ValueError:
        return None


class RuleEngineService:
    """
    Avalia regras SE -> ENTÃO em ordem crescente de prioridade (a primeira que casa vence).
    - match_field: description | amount | account_id
    - match_operator: contains | starts_with | regex | equals | gt | lt
    Comparações de texto ignoram maiúsculas e acentos ("alimentacao" casa "ALIMENTAÇÃO").
    Comparações de valor usam o valor absoluto (R$ 50 casa -50,00 e +50,00).
    """

    def matches(self, rule: CategorizationRule, target: RuleTarget) -> bool:
        val = (rule.match_value or "").strip()
        if not val:
            return False

        if rule.match_field == "amount":
            expected = _to_float(val)
            if expected is None:
                return False
            actual = abs(float(target.amount))
            expected = abs(expected)
            op = rule.match_operator
            if op == "equals":
                return abs(actual - expected) < 0.005
            if op == "gt":
                return actual > expected
            if op == "lt":
                return actual < expected
            return False

        if rule.match_field == "account_id":
            return target.account_id == val

        haystack = normalize_text(target.description)
        needle = normalize_text(val)
        op = rule.match_operator
        if op == "contains":
            return needle in haystack
        if op == "starts_with":
            return haystack.startswith(needle)
        if op == "equals":
            return haystack == needle
        if op == "regex":
            try:
                return bool(re.search(val, target.description, flags=re.IGNORECASE)) or bool(
                    re.search(val, haystack, flags=re.IGNORECASE)
                )
            except re.error:
                return False
        return False

    def evaluate(
        self,
        rules: list[CategorizationRule],
        target: RuleTarget,
        *,
        current_kind: str | None = None,
    ) -> RuleEvaluation:
        if current_kind == "internal_transfer":
            return RuleEvaluation(matched=False)

        for rule in sorted(rules, key=lambda r: (r.priority, r.id or "")):
            if getattr(rule, "is_active", True) is False:
                continue
            if self.matches(rule, target):
                cat_id = rule.target_category_id if rule.target_kind == "expense" else None
                return RuleEvaluation(matched=True, category_id=cat_id, kind=rule.target_kind, applied_rule_id=rule.id)
        return RuleEvaluation(matched=False)

    def reapply_all(self, db: Session, user_id: str) -> int:
        """
        Reavalia todas as regras ativas sobre os lançamentos existentes,
        respeitando edições manuais e transferências internas. Retorna quantos mudaram.
        """
        db.flush()  # a sessão usa autoflush=False; garante que alterações pendentes entram na consulta
        rules = list(
            db.scalars(
                select(CategorizationRule).where(
                    CategorizationRule.user_id == user_id, CategorizationRule.is_active.is_(True)
                )
            ).all()
        )
        txs = db.scalars(
            select(Transaction).where(
                Transaction.user_id == user_id,
                Transaction.is_manual.is_(False),
                Transaction.kind != "internal_transfer",
            )
        ).all()
        changed = 0
        for tx in txs:
            res = self.evaluate(
                rules, RuleTarget(description=tx.clean_description, amount=tx.amount, account_id=tx.account_id)
            )
            if not res.matched:
                if tx.applied_rule_id is not None:
                    # A regra que categorizou este lançamento foi removida ou desativada.
                    tx.applied_rule_id = None
                    tx.category_id = None
                    tx.kind = "income" if tx.amount > 0 else "expense"
                    changed += 1
                continue
            new = (res.kind, res.category_id, res.applied_rule_id)
            if (tx.kind, tx.category_id, tx.applied_rule_id) != new:
                tx.kind, tx.category_id, tx.applied_rule_id = new
                changed += 1
        return changed
