from datetime import date

from app.core.auth import LOCAL_USER_ID
from app.models.domain import Account, Category, Transaction
from app.services.balances import recalculate_balances
from app.services.dashboard_service import DashboardService, days_left_in_month


def test_days_left_in_month():
    assert days_left_in_month("2026-12", date(2026, 12, 12)) == 20
    assert days_left_in_month("2026-12", date(2026, 12, 31)) == 1
    assert days_left_in_month("2026-11", date(2026, 12, 12)) == 0
    assert days_left_in_month("2027-01", date(2026, 12, 12)) == 31


def _tx(acc, ext, day, amount, kind, desc="x", cat=None, link=None):
    return Transaction(user_id=LOCAL_USER_ID, account_id=acc.id, external_id=ext, occurred_at=day, amount=amount,
                       raw_description=desc, clean_description=desc, kind=kind, category_id=cat, linked_transaction_id=link)


def test_burn_rate_refunds_reimbursements_and_variance_alert(db_session):
    db = db_session
    giro = Account(user_id=LOCAL_USER_ID, name="BB", institution="BB", role="daily_spending", opening_balance=500.0)
    db.add(giro)
    food = Category(user_id=LOCAL_USER_ID, name="Comida Teste", monthly_limit=100.0)
    db.add(food)
    db.flush()
    dinner = _tx(giro, "d", date(2026, 12, 5), -180.0, "expense", cat=food.id)
    db.add(dinner)
    db.flush()
    db.add_all(
        [
            _tx(giro, "r", date(2026, 12, 6), 20.0, "expense", "ESTORNO", cat=food.id),
            _tx(giro, "s", date(2026, 12, 7), 90.0, "split_reimbursement", link=dinner.id),
            _tx(giro, "i", date(2026, 12, 1), 1000.0, "income"),
        ]
    )
    db.flush()
    recalculate_balances(db, LOCAL_USER_ID)
    assert giro.current_balance == 500 - 180 + 20 + 90 + 1000

    out = DashboardService().build_summary(db, LOCAL_USER_ID, "2026-12", today=date(2026, 12, 12))
    k = out["kpis"]
    assert k["real_spend"] == 70.0  # 180 - 20 de estorno - 90 de reembolso
    assert k["days_left_in_month"] == 20
    assert k["daily_burn_rate"] == round(1430 / 20, 2)
    assert k["weekly_available"] == round(1430 / 20, 2) * 7
    food_row = next(b for b in out["budget_variance"] if b["name"] == "Comida Teste")
    assert food_row["spent"] == 70.0 and food_row["alert"] is False

    past = DashboardService().build_summary(db, LOCAL_USER_ID, "2026-12", today=date(2027, 1, 3))
    assert past["kpis"]["daily_burn_rate"] == 0.0
