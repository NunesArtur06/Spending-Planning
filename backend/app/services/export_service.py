import io
from datetime import datetime, timezone

from openpyxl import Workbook
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.domain import (
    Account,
    CategorizationRule,
    Category,
    Goal,
    PaycheckAllocation,
    Transaction,
    User,
)
from app.services.dashboard_service import month_bounds


class ExportService:
    def generate_excel_bytes(self, db: Session, user_id: str, month: str) -> bytes:
        start_dt, end_dt = month_bounds(month)

        accounts = {a.id: a.name for a in db.scalars(select(Account).where(Account.user_id == user_id)).all()}
        categories = {c.id: c.name for c in db.scalars(select(Category).where(Category.user_id == user_id)).all()}
        txs = db.scalars(
            select(Transaction)
            .where(
                Transaction.user_id == user_id,
                Transaction.occurred_at >= start_dt,
                Transaction.occurred_at <= end_dt,
            )
            .order_by(Transaction.occurred_at.desc())
        ).all()

        wb = Workbook()
        ws = wb.active
        ws.title = f"Extrato {month}"

        headers = [
            "Data",
            "Conta",
            "Descrição Limpa",
            "Categoria",
            "Tipo",
            "Valor",
            "Arquivo Fonte",
            "External ID",
        ]
        ws.append(headers)

        for t in txs:
            ws.append(
                [
                    t.occurred_at.isoformat(),
                    accounts.get(t.account_id, t.account_id),
                    t.clean_description,
                    categories.get(t.category_id or "", "—"),
                    t.kind,
                    round(float(t.amount), 2),
                    t.source_file,
                    t.external_id,
                ]
            )

        buf = io.BytesIO()
        wb.save(buf)
        buf.seek(0)
        return buf.getvalue()

    def build_portable_backup(self, db: Session, user_id: str) -> dict:
        user = db.get(User, user_id)
        accounts = db.scalars(select(Account).where(Account.user_id == user_id)).all()
        categories = db.scalars(select(Category).where(Category.user_id == user_id)).all()
        transactions = db.scalars(select(Transaction).where(Transaction.user_id == user_id)).all()
        rules = db.scalars(select(CategorizationRule).where(CategorizationRule.user_id == user_id)).all()
        allocations = db.scalars(select(PaycheckAllocation).where(PaycheckAllocation.user_id == user_id)).all()
        goals = db.scalars(select(Goal).where(Goal.user_id == user_id)).all()

        return {
            "version": "1.0.0",
            "exported_at": datetime.now(timezone.utc).isoformat(),
            "profile": {
                "id": user.id if user else user_id,
                "email": user.email if user else None,
                "full_name": user.full_name if user else None,
                "cpf_partial": user.cpf_partial if user else None,
                "currency_code": user.currency_code if user else "BRL",
                "privacy_mode_default": user.privacy_mode_default if user else False,
                "onboarding_completed": user.onboarding_completed if user else False,
            },
            "accounts": [
                {
                    "id": a.id,
                    "name": a.name,
                    "institution": a.institution,
                    "role": a.role,
                    "parser_preset": a.parser_preset,
                    "custom_mapping_json": a.custom_mapping_json,
                    "monthly_limit": a.monthly_limit,
                    "current_balance": a.current_balance,
                }
                for a in accounts
            ],
            "categories": [
                {
                    "id": c.id,
                    "name": c.name,
                    "icon_name": c.icon_name,
                    "color": c.color,
                    "monthly_limit": c.monthly_limit,
                    "is_system": c.is_system,
                }
                for c in categories
            ],
            "transactions": [
                {
                    "id": t.id,
                    "account_id": t.account_id,
                    "category_id": t.category_id,
                    "external_id": t.external_id,
                    "occurred_at": t.occurred_at.isoformat(),
                    "amount": t.amount,
                    "raw_description": t.raw_description,
                    "clean_description": t.clean_description,
                    "kind": t.kind,
                    "source_file": t.source_file,
                    "applied_rule_id": t.applied_rule_id,
                    "linked_transaction_id": t.linked_transaction_id,
                }
                for t in transactions
            ],
            "categorization_rules": [
                {
                    "id": r.id,
                    "priority": r.priority,
                    "match_field": r.match_field,
                    "match_operator": r.match_operator,
                    "match_value": r.match_value,
                    "target_category_id": r.target_category_id,
                    "target_kind": r.target_kind,
                }
                for r in rules
            ],
            "paycheck_allocations": [
                {
                    "id": p.id,
                    "label": p.label,
                    "allocation_type": p.allocation_type,
                    "value": p.value,
                    "target_account_id": p.target_account_id,
                    "goal_id": p.goal_id,
                    "priority_order": p.priority_order,
                }
                for p in allocations
            ],
            "goals": [
                {
                    "id": g.id,
                    "name": g.name,
                    "target_amount": g.target_amount,
                    "current_amount": g.current_amount,
                    "deadline": g.deadline.isoformat() if g.deadline else None,
                }
                for g in goals
            ],
        }
