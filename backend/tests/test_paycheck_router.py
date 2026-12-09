from app.models.domain import PaycheckAllocation
from app.services.paycheck_router import PaycheckRouterService


def test_paycheck_router_cascade_math():
    allocs = [
        PaycheckAllocation(
            id="a4",
            user_id="u1",
            label="Aporte Reserva",
            allocation_type="remainder",
            value=100.0,
            target_account_id="nu-rs",
            priority_order=4,
        ),
        PaycheckAllocation(
            id="a1",
            user_id="u1",
            label="Dízimo 10%",
            allocation_type="percentage",
            value=10.0,
            target_account_id=None,
            priority_order=1,
        ),
        PaycheckAllocation(
            id="a2",
            user_id="u1",
            label="Conta Giro BB",
            allocation_type="fixed_amount",
            value=470.0,
            target_account_id="bb",
            priority_order=2,
        ),
        PaycheckAllocation(
            id="a3",
            user_id="u1",
            label="Fatura Nubank",
            allocation_type="fixed_amount",
            value=101.0,
            target_account_id="nu-cc",
            priority_order=3,
        ),
    ]

    res = PaycheckRouterService().simulate(1521.00, allocs)
    assert res.income_amount == 1521.00
    assert res.total_allocated == 1521.00
    assert res.unallocated_remainder == 0.0

    by_id = {s.id: s for s in res.steps}
    assert by_id["a1"].allocated_amount == 152.10
    assert by_id["a2"].allocated_amount == 470.00
    assert by_id["a3"].allocated_amount == 101.00
    assert by_id["a4"].allocated_amount == 797.90


def test_paycheck_router_caps_fixed_when_income_is_low():
    allocs = [
        PaycheckAllocation(
            id="a1",
            user_id="u1",
            label="Dízimo 10%",
            allocation_type="percentage",
            value=10.0,
            priority_order=1,
        ),
        PaycheckAllocation(
            id="a2",
            user_id="u1",
            label="Conta Giro",
            allocation_type="fixed_amount",
            value=500.0,
            priority_order=2,
        ),
    ]
    res = PaycheckRouterService().simulate(400.00, allocs)
    assert res.steps[0].allocated_amount == 40.00
    assert res.steps[1].allocated_amount == 360.00
    assert res.unallocated_remainder == 0.0
