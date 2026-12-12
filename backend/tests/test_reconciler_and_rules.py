from datetime import date

from app.models.domain import CategorizationRule, User
from app.services.parsers.base import ParsedTransaction
from app.services.reconciler import ReconcilerService
from app.services.rule_engine import RuleEngineService, RuleTarget


def test_reconciler_detects_own_transfers_liquidity_and_invoice_payments():
    user = User(
        id="u1",
        email="artur@example.com",
        full_name="Artur Silva",
        cpf_partial="***.456.789-**",
    )
    rows = [
        ParsedTransaction(
            external_id="1",
            occurred_at=date(2026, 12, 1),
            amount=-470.0,
            raw_description="PIX ENVIADO ARTUR SILVA CPF 456789",
            clean_description="PIX ENVIADO ARTUR SILVA CPF 456789",
            suggested_kind="expense",
            source_file="f.csv",
        ),
        ParsedTransaction(
            external_id="2",
            occurred_at=date(2026, 12, 1),
            amount=-200.0,
            raw_description="Aplicação RDB Caixinha",
            clean_description="Aplicação RDB Caixinha",
            suggested_kind="expense",
            source_file="f.csv",
        ),
        ParsedTransaction(
            external_id="3",
            occurred_at=date(2026, 12, 1),
            amount=-101.0,
            raw_description="Pagamento de fatura Nubank",
            clean_description="Pagamento de fatura Nubank",
            suggested_kind="expense",
            source_file="f.csv",
        ),
        ParsedTransaction(
            external_id="4",
            occurred_at=date(2026, 12, 2),
            amount=-58.9,
            raw_description="Uber Viagem",
            clean_description="Uber Viagem",
            suggested_kind="expense",
            source_file="f.csv",
        ),
    ]

    ReconcilerService().apply(rows, user)
    assert rows[0].suggested_kind == "internal_transfer"
    assert rows[1].suggested_kind == "internal_transfer"
    assert rows[2].suggested_kind == "internal_transfer"
    assert rows[3].suggested_kind == "expense"


def test_rule_engine_evaluates_by_priority_and_operators():
    rules = [
        CategorizationRule(
            id="r2",
            user_id="u1",
            priority=20,
            match_field="description",
            match_operator="contains",
            match_value="Uber",
            target_category_id="cat-other",
            target_kind="expense",
        ),
        CategorizationRule(
            id="r1",
            user_id="u1",
            priority=5,
            match_field="description",
            match_operator="regex",
            match_value=r"^uber\s+viagem",
            target_category_id="cat-transport",
            target_kind="expense",
        ),
        CategorizationRule(
            id="r3",
            user_id="u1",
            priority=30,
            match_field="amount",
            match_operator="equals",
            match_value="21.90",
            target_category_id="cat-subs",
            target_kind="expense",
        ),
    ]
    engine = RuleEngineService()

    res_uber = engine.evaluate(
        rules,
        RuleTarget(description="Uber Viagem Centro", amount=-58.90, account_id="nu-cc"),
        current_kind="expense",
    )
    assert res_uber.matched is True
    assert res_uber.category_id == "cat-transport"
    assert res_uber.applied_rule_id == "r1"

    res_amt = engine.evaluate(
        rules,
        RuleTarget(description="Streaming", amount=-21.90, account_id="nu-cc"),
        current_kind="expense",
    )
    assert res_amt.matched is True
    assert res_amt.category_id == "cat-subs"
    assert res_amt.applied_rule_id == "r3"

    # Does not override internal transfers
    res_int = engine.evaluate(
        rules,
        RuleTarget(description="Uber Reembolso Interno", amount=-21.90, account_id="brb"),
        current_kind="internal_transfer",
    )
    assert res_int.matched is False


# --- Casos adicionais (endurecimento) ---
from sqlalchemy import select  # noqa: E402

from app.core.auth import LOCAL_USER_ID  # noqa: E402
from app.models.domain import Account, Transaction  # noqa: E402


def _rule(**kw):
    base = dict(id="r", user_id="u1", priority=1, target_category_id="c", target_kind="expense", is_active=True)
    base.update(kw)
    return CategorizationRule(**base)


def test_rule_text_matching_ignores_accents_and_case():
    engine = RuleEngineService()
    rule = _rule(match_field="description", match_operator="contains", match_value="padaria sao joao")
    assert engine.matches(rule, RuleTarget(description="PADARIA SÃO JOÃO LTDA", amount=-5, account_id="a"))


def test_rule_amount_gt_lt_use_absolute_value():
    engine = RuleEngineService()
    gt = _rule(match_field="amount", match_operator="gt", match_value="1.000,00")
    lt = _rule(match_field="amount", match_operator="lt", match_value="10")
    assert engine.matches(gt, RuleTarget(description="x", amount=-1500.0, account_id="a"))
    assert not engine.matches(gt, RuleTarget(description="x", amount=-999.0, account_id="a"))
    assert engine.matches(lt, RuleTarget(description="x", amount=-9.99, account_id="a"))


def test_inactive_rules_are_skipped():
    engine = RuleEngineService()
    rule = _rule(match_field="description", match_operator="contains", match_value="uber", is_active=False)
    res = engine.evaluate([rule], RuleTarget(description="Uber", amount=-10, account_id="a"))
    assert res.matched is False


def test_user_name_only_counts_in_transfer_context():
    user = User(id="u1", email="e", full_name="Artur Silva", cpf_partial=None)
    rec = ReconcilerService()

    def p(desc):
        return ParsedTransaction("x", date(2026, 12, 1), -10.0, desc, desc, "expense", "f")

    assert rec.is_internal_transfer(p("PIX ENVIADO ARTUR SILVA"), user)
    assert not rec.is_internal_transfer(p("LIVRARIA ARTUR SILVA ME"), user)


def test_cross_account_pairing_links_both_sides(db_session):
    db = db_session
    a = Account(user_id=LOCAL_USER_ID, name="BRB", institution="BRB", role="income_hub")
    b = Account(user_id=LOCAL_USER_ID, name="BB", institution="BB", role="daily_spending")
    db.add_all([a, b])
    db.flush()
    out = Transaction(user_id=LOCAL_USER_ID, account_id=a.id, external_id="o", occurred_at=date(2026, 12, 2),
                      amount=-470.0, raw_description="PIX ENVIADO", clean_description="PIX ENVIADO", kind="expense")
    inc = Transaction(user_id=LOCAL_USER_ID, account_id=b.id, external_id="i", occurred_at=date(2026, 12, 3),
                      amount=470.0, raw_description="PIX RECEBIDO", clean_description="PIX RECEBIDO", kind="income")
    unrelated = Transaction(user_id=LOCAL_USER_ID, account_id=b.id, external_id="u", occurred_at=date(2026, 12, 3),
                            amount=470.0, raw_description="VENDA", clean_description="VENDA", kind="income")
    db.add_all([out, inc, unrelated])
    db.flush()
    paired = ReconcilerService().pair_cross_account(db, LOCAL_USER_ID, [out])
    assert paired == 1
    assert out.kind == inc.kind == "internal_transfer"
    assert out.linked_transaction_id == inc.id and inc.linked_transaction_id == out.id
    assert db.scalar(select(Transaction).where(Transaction.external_id == "u")).kind == "income"
