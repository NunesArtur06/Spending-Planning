from calendar import monthrange
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.domain import (
    Account,
    Category,
    Goal,
    PaycheckAllocation,
    Transaction,
)
from app.services.paycheck_router import PaycheckRouterService


def month_bounds(month_str: str) -> tuple[date, date]:
    year_s, mon_s = month_str.split("-")
    year, month = int(year_s), int(mon_s)
    last_day = monthrange(year, month)[1]
    return date(year, month, 1), date(year, month, last_day)


class DashboardService:
    def __init__(self) -> None:
        self.router = PaycheckRouterService()

    def build_summary(self, db: Session, user_id: str, month: str) -> dict:
        start_dt, end_dt = month_bounds(month)

        accounts = db.scalars(select(Account).where(Account.user_id == user_id)).all()
        categories = db.scalars(select(Category).where(Category.user_id == user_id)).all()
        goals = db.scalars(select(Goal).where(Goal.user_id == user_id)).all()
        allocations = db.scalars(
            select(PaycheckAllocation).where(PaycheckAllocation.user_id == user_id)
        ).all()

        txs = db.scalars(
            select(Transaction).where(
                Transaction.user_id == user_id,
                Transaction.occurred_at >= start_dt,
                Transaction.occurred_at <= end_dt,
            )
        ).all()

        # Reimbursements linked to original expenses
        reimbursed_by_tx: dict[str, float] = {}
        for t in txs:
            if t.kind == "split_reimbursement" and t.linked_transaction_id:
                reimbursed_by_tx[t.linked_transaction_id] = round(
                    reimbursed_by_tx.get(t.linked_transaction_id, 0.0) + abs(t.amount),
                    2,
                )

        income_total = round(sum(abs(t.amount) for t in txs if t.kind == "income"), 2)
        internal_transfers_total = round(
            sum(abs(t.amount) for t in txs if t.kind == "internal_transfer"), 2
        )
        invested_total = round(
            sum(abs(t.amount) for t in txs if t.kind == "investment"), 2
        )

        # Real spend per category deducting split reimbursements
        spent_by_cat: dict[str, float] = {c.id: 0.0 for c in categories}
        uncategorized_spend = 0.0

        for t in txs:
            if t.kind != "expense":
                continue
            gross = abs(t.amount)
            net = max(0.0, round(gross - reimbursed_by_tx.get(t.id, 0.0), 2))
            if t.category_id and t.category_id in spent_by_cat:
                spent_by_cat[t.category_id] = round(spent_by_cat[t.category_id] + net, 2)
            else:
                uncategorized_spend = round(uncategorized_spend + net, 2)

        real_spend = round(sum(spent_by_cat.values()) + uncategorized_spend, 2)

        # Daily spending burn rate
        daily_accounts = [a for a in accounts if a.role == "daily_spending"]
        daily_balance = round(sum(a.current_balance for a in daily_accounts), 2)
        weekly_available = daily_balance
        daily_burn_rate = round(daily_balance / 7.0, 2) if daily_balance > 0 else 0.0

        # Paycheck simulation & checklist reconciliation
        sim = self.router.simulate(income_total, allocations)
        checklist = []
        for step in sim.steps:
            reconciled = any(
                t.kind in {"internal_transfer", "investment"}
                and abs(abs(t.amount) - step.allocated_amount) < 0.05
                and (step.target_account_id is None or t.account_id == step.target_account_id or True)
                for t in txs
            )
            checklist.append(
                {
                    "id": step.id,
                    "label": step.label,
                    "allocation_type": step.allocation_type,
                    "value": step.value,
                    "amount": step.allocated_amount,
                    "share_pct": step.share_of_income_pct,
                    "target_account_id": step.target_account_id,
                    "goal_id": step.goal_id,
                    "reconciled": reconciled and step.allocated_amount > 0,
                }
            )

        savings_rate = round((invested_total / income_total) * 100.0, 2) if income_total > 0 else 0.0

        # Waterfall P&L steps
        waterfall = [
            {"label": "Renda Líquida", "amount": income_total, "kind": "income", "over_budget": False}
        ]
        budget_variance = []
        for c in categories:
            spent = spent_by_cat[c.id]
            limit = round(c.monthly_limit, 2)
            remaining = round(limit - spent, 2)
            var_pct = round(((spent - limit) / limit) * 100.0, 1) if limit > 0 else 0.0
            over = limit > 0 and spent > limit

            budget_variance.append(
                {
                    "category_id": c.id,
                    "name": c.name,
                    "monthly_limit": limit,
                    "spent": spent,
                    "remaining": remaining,
                    "variance_pct": var_pct,
                    "over_budget": over,
                }
            )
            if spent > 0:
                waterfall.append(
                    {
                        "label": c.name,
                        "amount": -spent,
                        "kind": "expense",
                        "over_budget": over,
                    }
                )

        if uncategorized_spend > 0:
            waterfall.append(
                {
                    "label": "Não categorizado",
                    "amount": -uncategorized_spend,
                    "kind": "expense",
                    "over_budget": False,
                }
            )

        surplus = round(income_total - real_spend, 2)
        waterfall.append(
            {
                "label": "Superávit / Aporte",
                "amount": surplus,
                "kind": "surplus",
                "over_budget": surplus < 0,
            }
        )

        goal_items = []
        for g in goals:
            progress = round(min(100.0, (g.current_amount / g.target_amount) * 100.0), 1) if g.target_amount > 0 else 0.0
            goal_items.append(
                {
                    "id": g.id,
                    "name": g.name,
                    "current_amount": round(g.current_amount, 2),
                    "target_amount": round(g.target_amount, 2),
                    "progress_pct": progress,
                    "deadline": g.deadline.isoformat() if g.deadline else None,
                }
            )

        return {
            "month": month,
            "kpis": {
                "net_income": income_total,
                "real_spend": real_spend,
                "internal_transfers_excluded": internal_transfers_total,
                "invested_total": invested_total,
                "savings_rate_pct": savings_rate,
                "daily_burn_rate": daily_burn_rate,
                "weekly_available": weekly_available,
            },
            "waterfall": waterfall,
            "budget_variance": budget_variance,
            "goals": goal_items,
            "paycheck_checklist": checklist,
        }
