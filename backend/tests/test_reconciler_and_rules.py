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
