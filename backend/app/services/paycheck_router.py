from dataclasses import dataclass

from app.models.domain import PaycheckAllocation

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
