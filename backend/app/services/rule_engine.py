import re
from dataclasses import dataclass

from app.models.domain import CategorizationRule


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


class RuleEngineService:
    """
    Evaluates user rules ordered by ascending priority:
    - match_field: description | amount | account_id
    - match_operator: contains | starts_with | regex | equals
    """

    def matches(self, rule: CategorizationRule, target: RuleTarget) -> bool:
        val = (rule.match_value or "").strip()
        if not val:
            return False

        if rule.match_field == "amount":
            try:
                expected = float(val.replace(",", "."))
            except ValueError:
                return False
            actual = abs(float(target.amount))
            if rule.match_operator == "equals":
                return abs(actual - expected) < 0.01 or abs(float(target.amount) - expected) < 0.01
            if rule.match_operator == "contains":
                return val in f"{target.amount:.2f}"
            return False

        haystack = target.account_id if rule.match_field == "account_id" else target.description
        h_lower = haystack.lower()
        v_lower = val.lower()

        if rule.match_operator == "contains":
            return v_lower in h_lower
        if rule.match_operator == "starts_with":
            return h_lower.startswith(v_lower)
        if rule.match_operator == "equals":
            return h_lower == v_lower
        if rule.match_operator == "regex":
            try:
                return bool(re.search(val, haystack, flags=re.IGNORECASE))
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

        ordered = sorted(rules, key=lambda r: r.priority)
        for rule in ordered:
            if self.matches(rule, target):
                cat_id = rule.target_category_id if rule.target_kind == "expense" else None
                return RuleEvaluation(
                    matched=True,
                    category_id=cat_id,
                    kind=rule.target_kind,
                    applied_rule_id=rule.id,
                )
        return RuleEvaluation(matched=False)
