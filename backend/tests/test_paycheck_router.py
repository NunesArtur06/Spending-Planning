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


# --- Execução mensal com baixa automática ---
from datetime import date  # noqa: E402

from app.core.auth import LOCAL_USER_ID  # noqa: E402
from app.models.domain import Account, Transaction  # noqa: E402
from app.services.paycheck_router import PaycheckRunService  # noqa: E402


def test_run_auto_matches_transfers_and_outgoing_payments(db_session):
    db = db_session
    hub = Account(user_id=LOCAL_USER_ID, name="BRB", institution="BRB", role="income_hub")
    giro = Account(user_id=LOCAL_USER_ID, name="BB", institution="BB", role="daily_spending")
    db.add_all([hub, giro])
    db.flush()
    db.add_all(
        [
            PaycheckAllocation(user_id=LOCAL_USER_ID, label="Dízimo", allocation_type="percentage", value=10, priority_order=1),
            PaycheckAllocation(user_id=LOCAL_USER_ID, label="Giro", allocation_type="fixed_amount", value=470,
                               target_account_id=giro.id, priority_order=2),
            PaycheckAllocation(user_id=LOCAL_USER_ID, label="Reserva", allocation_type="remainder", value=100, priority_order=3),
        ]
    )
    salary = Transaction(user_id=LOCAL_USER_ID, account_id=hub.id, external_id="s", occurred_at=date(2026, 12, 1),
                         amount=1521.0, raw_description="SALARIO", clean_description="SALARIO", kind="income")
    tithe = Transaction(user_id=LOCAL_USER_ID, account_id=hub.id, external_id="t", occurred_at=date(2026, 12, 2),
                        amount=-152.10, raw_description="PIX IGREJA", clean_description="PIX IGREJA", kind="expense")
    giro_in = Transaction(user_id=LOCAL_USER_ID, account_id=giro.id, external_id="g", occurred_at=date(2026, 12, 2),
                          amount=470.0, raw_description="PIX RECEBIDO", clean_description="PIX RECEBIDO", kind="internal_transfer")
    db.add_all([salary, tithe, giro_in])
    db.flush()

    svc = PaycheckRunService()
    run = svc.maybe_create_from_income(db, LOCAL_USER_ID, [salary])
    assert run is not None and run.month == "2026-12"
    items = {i.label: i for i in svc.items(db, run.id)}
    assert items["Dízimo"].matched_transaction_id == tithe.id
    assert items["Giro"].matched_transaction_id == giro_in.id
    assert items["Reserva"].matched_transaction_id is None
    # Não cria uma segunda execução no mesmo mês.
    assert svc.maybe_create_from_income(db, LOCAL_USER_ID, [salary]) is None
