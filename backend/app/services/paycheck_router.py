from dataclasses import dataclass
from datetime import date, timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.domain import (
    Account,
    PaycheckAllocation,
    PaycheckRun,
    PaycheckRunItem,
    Transaction,
)

PHASE_ORDER = {
    "percentage": 0,
    "fixed_amount": 1,
    "remainder": 2,
}


@dataclass(frozen=True)
class AllocationStepResult:
    id: str
    label: str
    allocation_type: str
    value: float
    allocated_amount: float
    share_of_income_pct: float
    remaining_after: float
    target_account_id: str | None
    goal_id: str | None
    priority_order: int


@dataclass(frozen=True)
class PaycheckSimulationResult:
    income_amount: float
    total_allocated: float
    unallocated_remainder: float
    steps: list[AllocationStepResult]


class PaycheckRouterService:
    """
    Executes the ordered paycheck cascade:
    1) percentage (e.g. 10% unconditional)
    2) fixed_amount (e.g. daily spending cap & credit card coverage)
    3) remainder (% of remaining balance routed to goals/savings)
    """

    def simulate(
        self,
        income_amount: float,
        allocations: list[PaycheckAllocation],
    ) -> PaycheckSimulationResult:
        gross = round(max(0.0, float(income_amount)), 2)
        remaining = gross

        ordered = sorted(
            allocations,
            key=lambda a: (PHASE_ORDER.get(a.allocation_type, 9), a.priority_order),
        )

        steps: list[AllocationStepResult] = []
        total_allocated = 0.0

        for alloc in ordered:
            val = float(alloc.value)
            if alloc.allocation_type == "percentage":
                allocated = round(gross * (val / 100.0), 2)
                allocated = min(allocated, remaining)
            elif alloc.allocation_type == "fixed_amount":
                allocated = round(min(max(0.0, val), max(0.0, remaining)), 2)
            elif alloc.allocation_type == "remainder":
                allocated = round(max(0.0, remaining) * (val / 100.0), 2)
            else:
                allocated = 0.0

            remaining = round(max(0.0, remaining - allocated), 2)
            total_allocated = round(total_allocated + allocated, 2)
            share_pct = round((allocated / gross) * 100.0, 2) if gross > 0 else 0.0

            steps.append(
                AllocationStepResult(
                    id=alloc.id,
                    label=alloc.label,
                    allocation_type=alloc.allocation_type,
                    value=val,
                    allocated_amount=allocated,
                    share_of_income_pct=share_pct,
                    remaining_after=remaining,
                    target_account_id=alloc.target_account_id,
                    goal_id=alloc.goal_id,
                    priority_order=alloc.priority_order,
                )
            )

        return PaycheckSimulationResult(
            income_amount=gross,
            total_allocated=total_allocated,
            unallocated_remainder=remaining,
            steps=steps,
        )


# ---------------------------------------------------------------------------
# Execução mensal: checklist persistido + baixa automática pelos extratos
# ---------------------------------------------------------------------------



# Tolerância para casar o valor planejado com o lançamento real (centavos de arredondamento/tarifas).
MATCH_TOLERANCE = 0.05
# Quantos dias depois do salário a transferência pode aparecer e ainda contar.
MATCH_WINDOW_DAYS = 10


class PaycheckRunService:
    def __init__(self) -> None:
        self.router = PaycheckRouterService()

    def get_run(self, db: Session, user_id: str, month: str) -> PaycheckRun | None:
        return db.scalar(select(PaycheckRun).where(PaycheckRun.user_id == user_id, PaycheckRun.month == month))

    def items(self, db: Session, run_id: str) -> list[PaycheckRunItem]:
        return list(
            db.scalars(
                select(PaycheckRunItem).where(PaycheckRunItem.run_id == run_id).order_by(PaycheckRunItem.priority_order)
            ).all()
        )

    def create_run(
        self,
        db: Session,
        user_id: str,
        *,
        income_amount: float,
        income_date: date,
        income_transaction_id: str | None = None,
        replace: bool = False,
    ) -> PaycheckRun:
        month = income_date.strftime("%Y-%m")
        existing = self.get_run(db, user_id, month)
        if existing is not None:
            if not replace:
                return existing
            db.delete(existing)
            db.flush()

        allocations = db.scalars(select(PaycheckAllocation).where(PaycheckAllocation.user_id == user_id)).all()
        sim = self.router.simulate(income_amount, list(allocations))
        run = PaycheckRun(
            user_id=user_id,
            month=month,
            income_amount=sim.income_amount,
            income_date=income_date,
            income_transaction_id=income_transaction_id,
        )
        db.add(run)
        db.flush()
        for step in sim.steps:
            db.add(
                PaycheckRunItem(
                    run_id=run.id,
                    allocation_id=step.id,
                    label=step.label,
                    allocation_type=step.allocation_type,
                    value=step.value,
                    amount=step.allocated_amount,
                    target_account_id=step.target_account_id,
                    goal_id=step.goal_id,
                    priority_order=step.priority_order,
                )
            )
        db.flush()
        self.auto_match(db, user_id, run)
        return run

    def maybe_create_from_income(self, db: Session, user_id: str, inserted: list[Transaction]) -> PaycheckRun | None:
        """
        Detecta o salário: maior entrada 'income' numa conta income_hub sem execução no mês.
        Só cria se o usuário já configurou regras de distribuição.
        """
        has_rules = db.scalar(select(PaycheckAllocation.id).where(PaycheckAllocation.user_id == user_id).limit(1))
        if not has_rules:
            return None
        hub_ids = set(
            db.scalars(select(Account.id).where(Account.user_id == user_id, Account.role == "income_hub")).all()
        )
        incomes = [t for t in inserted if t.kind == "income" and t.account_id in hub_ids and t.amount > 0]
        created = None
        by_month: dict[str, Transaction] = {}
        for t in incomes:
            key = t.occurred_at.strftime("%Y-%m")
            if key not in by_month or t.amount > by_month[key].amount:
                by_month[key] = t
        for month, tx in by_month.items():
            if self.get_run(db, user_id, month) is None:
                created = self.create_run(
                    db, user_id, income_amount=tx.amount, income_date=tx.occurred_at, income_transaction_id=tx.id
                )
        return created

    def auto_match(self, db: Session, user_id: str, run: PaycheckRun) -> int:
        """
        Dá baixa nos itens pendentes procurando, a partir da data do salário:
        1) uma ENTRADA do valor planejado na conta destino do item; ou
        2) uma SAÍDA do valor planejado em qualquer conta income_hub (ex.: dízimo, PIX para terceiros).
        Cada lançamento só quita um item.
        """
        items = [i for i in self.items(db, run.id) if i.matched_transaction_id is None and i.amount > 0]
        if not items:
            return 0
        start = run.income_date - timedelta(days=1)
        end = run.income_date + timedelta(days=MATCH_WINDOW_DAYS)
        txs = db.scalars(
            select(Transaction)
            .where(Transaction.user_id == user_id, Transaction.occurred_at >= start, Transaction.occurred_at <= end)
            .order_by(Transaction.occurred_at)
        ).all()
        used = set(
            db.scalars(
                select(PaycheckRunItem.matched_transaction_id).where(
                    PaycheckRunItem.run_id == run.id, PaycheckRunItem.matched_transaction_id.is_not(None)
                )
            ).all()
        )
        hub_ids = set(
            db.scalars(select(Account.id).where(Account.user_id == user_id, Account.role == "income_hub")).all()
        )
        matched = 0
        for item in items:
            candidate = None
            if item.target_account_id:
                candidate = next(
                    (
                        t
                        for t in txs
                        if t.id not in used
                        and t.account_id == item.target_account_id
                        and t.amount > 0
                        and abs(t.amount - item.amount) <= MATCH_TOLERANCE
                    ),
                    None,
                )
            if candidate is None:
                candidate = next(
                    (
                        t
                        for t in txs
                        if t.id not in used
                        and t.account_id in hub_ids
                        and t.amount < 0
                        and abs(abs(t.amount) - item.amount) <= MATCH_TOLERANCE
                    ),
                    None,
                )
            if candidate is not None:
                item.matched_transaction_id = candidate.id
                item.executed = True
                used.add(candidate.id)
                matched += 1
        return matched

    def auto_match_open_runs(self, db: Session, user_id: str) -> int:
        runs = db.scalars(select(PaycheckRun).where(PaycheckRun.user_id == user_id)).all()
        return sum(self.auto_match(db, user_id, r) for r in runs)
