from calendar import monthrange
from datetime import date

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.domain import Account, Category, Goal, PaycheckAllocation, Transaction
from app.services.paycheck_router import PaycheckRouterService, PaycheckRunService

# Acima disso (em % do limite) a categoria entra em alerta na tabela de variância.
VARIANCE_ALERT_PCT = 10.0


def month_bounds(month_str: str) -> tuple[date, date]:
    year_s, mon_s = month_str.split("-")
    year, month = int(year_s), int(mon_s)
    if not 1 <= month <= 12:
        raise ValueError("Mês inválido.")
    last_day = monthrange(year, month)[1]
    return date(year, month, 1), date(year, month, last_day)


def days_left_in_month(month: str, today: date) -> int:
    """Dias restantes incluindo hoje. Mês passado = 0, mês futuro = mês inteiro."""
    start, end = month_bounds(month)
    if today > end:
        return 0
    if today < start:
        return (end - start).days + 1
    return (end - today).days + 1


class DashboardService:
    def __init__(self) -> None:
        self.router = PaycheckRouterService()
        self.runs = PaycheckRunService()

    def build_summary(self, db: Session, user_id: str, month: str, today: date | None = None) -> dict:
        today = today or date.today()
        start_dt, end_dt = month_bounds(month)

        accounts = db.scalars(select(Account).where(Account.user_id == user_id)).all()
        categories = db.scalars(select(Category).where(Category.user_id == user_id).order_by(Category.name)).all()
        goals = db.scalars(select(Goal).where(Goal.user_id == user_id)).all()
        txs = db.scalars(
            select(Transaction).where(
                Transaction.user_id == user_id,
                Transaction.occurred_at >= start_dt,
                Transaction.occurred_at <= end_dt,
            )
        ).all()

        # Reembolsos de rateio vinculados à despesa original (podem cair em outro mês).
        reimbursed_by_tx: dict[str, float] = {}
        reimbursements = db.scalars(
            select(Transaction).where(
                Transaction.user_id == user_id,
                Transaction.kind == "split_reimbursement",
                Transaction.linked_transaction_id.is_not(None),
            )
        ).all()
        for t in reimbursements:
            key = t.linked_transaction_id or ""
            reimbursed_by_tx[key] = round(reimbursed_by_tx.get(key, 0.0) + abs(t.amount), 2)

        income_total = round(sum(t.amount for t in txs if t.kind == "income"), 2)
        # Conta só as saídas para não somar o mesmo dinheiro duas vezes (saída numa conta + entrada na outra).
        internal_transfers_total = round(sum(-t.amount for t in txs if t.kind == "internal_transfer" and t.amount < 0), 2)
        invested_total = round(sum(-t.amount for t in txs if t.kind == "investment"), 2)
        unlinked_reimbursements = round(
            sum(t.amount for t in txs if t.kind == "split_reimbursement" and not t.linked_transaction_id), 2
        )

        # Gasto real por categoria: despesas (negativas) menos estornos (positivos) e reembolsos vinculados.
        spent_by_cat: dict[str, float] = {c.id: 0.0 for c in categories}
        uncategorized_spend = 0.0
        for t in txs:
            if t.kind != "expense":
                continue
            net = -t.amount - reimbursed_by_tx.get(t.id, 0.0)
            if t.category_id in spent_by_cat:
                spent_by_cat[t.category_id] = round(spent_by_cat[t.category_id] + net, 2)
            else:
                uncategorized_spend = round(uncategorized_spend + net, 2)
        spent_by_cat = {k: max(0.0, v) for k, v in spent_by_cat.items()}
        uncategorized_spend = max(0.0, round(uncategorized_spend - unlinked_reimbursements, 2))
        real_spend = round(sum(spent_by_cat.values()) + uncategorized_spend, 2)

        # Burn rate: quanto ainda dá para gastar por dia/semana nas contas do dia a dia até o fim do mês.
        daily_balance = round(sum(a.current_balance for a in accounts if a.role == "daily_spending"), 2)
        days_left = days_left_in_month(month, today)
        if days_left > 0 and daily_balance > 0:
            daily_burn_rate = round(daily_balance / days_left, 2)
            weekly_available = round(daily_burn_rate * min(7, days_left), 2)
        else:
            daily_burn_rate = 0.0
            weekly_available = 0.0

        checklist, checklist_source, run_income = self._checklist(db, user_id, month, accounts)

        savings_rate = round((invested_total / income_total) * 100.0, 2) if income_total > 0 else 0.0

        waterfall = [{"label": "Renda Líquida", "amount": income_total, "kind": "income", "over_budget": False}]
        budget_variance = []
        for c in categories:
            spent = spent_by_cat[c.id]
            limit = round(c.monthly_limit, 2)
            var_pct = round(((spent - limit) / limit) * 100.0, 1) if limit > 0 else 0.0
            budget_variance.append(
                {
                    "category_id": c.id,
                    "name": c.name,
                    "monthly_limit": limit,
                    "spent": spent,
                    "remaining": round(limit - spent, 2),
                    "variance_pct": var_pct,
                    "over_budget": limit > 0 and spent > limit,
                    "alert": limit > 0 and var_pct > VARIANCE_ALERT_PCT,
                }
            )
            if spent > 0:
                waterfall.append(
                    {"label": c.name, "amount": -spent, "kind": "expense", "over_budget": limit > 0 and spent > limit}
                )
        if uncategorized_spend > 0:
            waterfall.append(
                {"label": "Não categorizado", "amount": -uncategorized_spend, "kind": "expense", "over_budget": False}
            )
        if invested_total > 0:
            waterfall.append({"label": "Investimentos", "amount": -invested_total, "kind": "expense", "over_budget": False})
        surplus = round(income_total - real_spend - invested_total, 2)
        waterfall.append({"label": "Superávit", "amount": surplus, "kind": "surplus", "over_budget": surplus < 0})

        goal_items = [
            {
                "id": g.id,
                "name": g.name,
                "current_amount": round(g.current_amount, 2),
                "target_amount": round(g.target_amount, 2),
                "progress_pct": round(min(100.0, (g.current_amount / g.target_amount) * 100.0), 1)
                if g.target_amount > 0
                else 0.0,
                "deadline": g.deadline.isoformat() if g.deadline else None,
                "account_id": g.account_id,
            }
            for g in goals
        ]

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
                "daily_accounts_balance": daily_balance,
                "days_left_in_month": days_left,
                "uncategorized_count": sum(1 for t in txs if t.kind == "expense" and not t.category_id),
            },
            "waterfall": waterfall,
            "budget_variance": budget_variance,
            "goals": goal_items,
            "paycheck_checklist": checklist,
            "paycheck_checklist_source": checklist_source,
            "paycheck_income": run_income,
        }

    def _checklist(self, db: Session, user_id: str, month: str, accounts) -> tuple[list[dict], str, float]:
        run = self.runs.get_run(db, user_id, month)
        if run is not None:
            items = [
                {
                    "id": i.id,
                    "label": i.label,
                    "allocation_type": i.allocation_type,
                    "value": i.value,
                    "amount": i.amount,
                    "share_pct": round(i.amount / run.income_amount * 100.0, 2) if run.income_amount else 0.0,
                    "target_account_id": i.target_account_id,
                    "goal_id": i.goal_id,
                    "executed": i.executed,
                    "reconciled": i.matched_transaction_id is not None,
                    "matched_transaction_id": i.matched_transaction_id,
                }
                for i in self.runs.items(db, run.id)
            ]
            return items, "run", run.income_amount

        # Sem salário registrado no mês: mostra a projeção a partir da maior entrada nas contas de renda.
        hub_ids = {a.id for a in accounts if a.role == "income_hub"}
        start, end = month_bounds(month)
        biggest = 0.0
        if hub_ids:
            biggest = max(
                db.scalars(
                    select(Transaction.amount).where(
                        Transaction.user_id == user_id,
                        Transaction.account_id.in_(hub_ids),
                        Transaction.kind == "income",
                        Transaction.occurred_at >= start,
                        Transaction.occurred_at <= end,
                    )
                ).all(),
                default=0.0,
            )
        allocations = db.scalars(select(PaycheckAllocation).where(PaycheckAllocation.user_id == user_id)).all()
        if not allocations or biggest <= 0:
            return [], "none", 0.0
        sim = self.router.simulate(biggest, list(allocations))
        items = [
            {
                "id": s.id,
                "label": s.label,
                "allocation_type": s.allocation_type,
                "value": s.value,
                "amount": s.allocated_amount,
                "share_pct": s.share_of_income_pct,
                "target_account_id": s.target_account_id,
                "goal_id": s.goal_id,
                "executed": False,
                "reconciled": False,
                "matched_transaction_id": None,
            }
            for s in sim.steps
        ]
        return items, "projection", sim.income_amount
