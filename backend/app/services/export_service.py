import io
from datetime import date, datetime, timezone

from openpyxl import Workbook
from openpyxl.styles import Alignment, Font, PatternFill
from openpyxl.utils import get_column_letter
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.models.domain import (
    Account,
    CategorizationRule,
    Category,
    Goal,
    PaycheckAllocation,
    PaycheckRun,
    Transaction,
    User,
    new_uuid,
)
from app.services.balances import recalculate_balances
from app.services.dashboard_service import DashboardService, month_bounds

BACKUP_VERSION = "2.0.0"
BRL_FORMAT = '"R$" #,##0.00;[Red]-"R$" #,##0.00'
KIND_LABELS = {
    "income": "Entrada",
    "expense": "Despesa",
    "internal_transfer": "Transferência interna",
    "investment": "Investimento",
    "split_reimbursement": "Reembolso de rateio",
}
HEADER_FILL = PatternFill("solid", fgColor="003366")
HEADER_FONT = Font(bold=True, color="FFFFFF")


def _style_sheet(ws, money_cols: list[int], widths: list[int]) -> None:
    for cell in ws[1]:
        cell.fill = HEADER_FILL
        cell.font = HEADER_FONT
        cell.alignment = Alignment(vertical="center")
    ws.freeze_panes = "A2"
    if ws.max_row > 1:
        ws.auto_filter.ref = ws.dimensions
    for idx, width in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(idx)].width = width
    for col in money_cols:
        for row in ws.iter_rows(min_row=2, min_col=col, max_col=col):
            row[0].number_format = BRL_FORMAT


class ExportService:
    def generate_excel_bytes(self, db: Session, user_id: str, month: str) -> bytes:
        start_dt, end_dt = month_bounds(month)
        accounts = {a.id: a.name for a in db.scalars(select(Account).where(Account.user_id == user_id)).all()}
        categories = {c.id: c.name for c in db.scalars(select(Category).where(Category.user_id == user_id)).all()}
        txs = db.scalars(
            select(Transaction)
            .where(Transaction.user_id == user_id, Transaction.occurred_at >= start_dt, Transaction.occurred_at <= end_dt)
            .order_by(Transaction.occurred_at.desc())
        ).all()

        wb = Workbook()
        ws = wb.active
        ws.title = "Lançamentos"
        ws.append(["Data", "Conta", "Descrição", "Categoria", "Tipo", "Valor", "Arquivo de origem", "ID externo"])
        for t in txs:
            ws.append(
                [
                    t.occurred_at,
                    accounts.get(t.account_id, t.account_id),
                    t.clean_description,
                    categories.get(t.category_id or "", ""),
                    KIND_LABELS.get(t.kind, t.kind),
                    round(float(t.amount), 2),
                    t.source_file,
                    t.external_id,
                ]
            )
        for row in ws.iter_rows(min_row=2, min_col=1, max_col=1):
            row[0].number_format = "DD/MM/YYYY"
        _style_sheet(ws, money_cols=[6], widths=[12, 22, 48, 20, 22, 14, 28, 40])

        summary = DashboardService().build_summary(db, user_id, month)
        ws2 = wb.create_sheet("Orçamento")
        ws2.append(["Categoria", "Limite", "Gasto", "Restante", "Variação %", "Alerta"])
        for b in summary["budget_variance"]:
            ws2.append(
                [b["name"], b["monthly_limit"], b["spent"], b["remaining"], b["variance_pct"] / 100, "Sim" if b["alert"] else ""]
            )
        for row in ws2.iter_rows(min_row=2, min_col=5, max_col=5):
            row[0].number_format = "0.0%"
        _style_sheet(ws2, money_cols=[2, 3, 4], widths=[26, 14, 14, 14, 12, 8])

        ws3 = wb.create_sheet("Resumo")
        k = summary["kpis"]
        for label, value in [
            ("Mês", month),
            ("Renda líquida", k["net_income"]),
            ("Gasto real", k["real_spend"]),
            ("Investido", k["invested_total"]),
            ("Taxa de poupança", k["savings_rate_pct"] / 100),
            ("Transferências internas (excluídas)", k["internal_transfers_excluded"]),
        ]:
            ws3.append([label, value])
        for r in (2, 3, 4, 6):
            ws3.cell(row=r, column=2).number_format = BRL_FORMAT
        ws3.cell(row=5, column=2).number_format = "0.0%"
        ws3.column_dimensions["A"].width = 38
        ws3.column_dimensions["B"].width = 18

        buf = io.BytesIO()
        wb.save(buf)
        return buf.getvalue()

    def build_portable_backup(self, db: Session, user_id: str) -> dict:
        user = db.get(User, user_id)

        def rows(model):
            return db.scalars(select(model).where(model.user_id == user_id)).all()

        def dump(obj, fields: list[str]) -> dict:
            out = {}
            for f in fields:
                v = getattr(obj, f)
                out[f] = v.isoformat() if isinstance(v, (date, datetime)) else v
            return out

        return {
            "version": BACKUP_VERSION,
            "exported_at": datetime.now(timezone.utc).isoformat(),
            "profile": dump(user, ["full_name", "cpf_partial", "currency_code", "privacy_mode_default", "onboarding_completed"])
            if user
            else {},
            "accounts": [
                dump(a, ["id", "name", "institution", "role", "parser_preset", "custom_mapping_json", "monthly_limit", "opening_balance"])
                for a in rows(Account)
            ],
            "categories": [dump(c, ["id", "name", "icon_name", "color", "monthly_limit", "is_system"]) for c in rows(Category)],
            "goals": [dump(g, ["id", "name", "target_amount", "current_amount", "deadline", "account_id"]) for g in rows(Goal)],
            "categorization_rules": [
                dump(r, ["id", "name", "priority", "match_field", "match_operator", "match_value", "target_category_id", "target_kind", "is_active"])
                for r in rows(CategorizationRule)
            ],
            "paycheck_allocations": [
                dump(p, ["id", "label", "allocation_type", "value", "target_account_id", "goal_id", "priority_order"])
                for p in rows(PaycheckAllocation)
            ],
            "transactions": [
                dump(
                    t,
                    [
                        "id", "account_id", "category_id", "external_id", "occurred_at", "amount", "raw_description",
                        "clean_description", "kind", "source_file", "applied_rule_id", "linked_transaction_id", "is_manual",
                    ],
                )
                for t in rows(Transaction)
            ],
        }

    def restore_portable_backup(self, db: Session, user_id: str, data: dict) -> dict:
        """
        Substitui TODOS os dados do usuário pelo conteúdo do backup.
        Os IDs são regerados (com mapa de-para), então o mesmo backup pode ser restaurado em outro usuário.
        """
        if not isinstance(data, dict) or "accounts" not in data or "transactions" not in data:
            raise ValueError("Arquivo não parece um backup deste app.")

        for model in (PaycheckRun, Transaction, PaycheckAllocation, CategorizationRule, Goal, Category, Account):
            db.execute(delete(model).where(model.user_id == user_id))
        db.flush()

        ids: dict[str, str] = {}

        def remap(old: str | None) -> str | None:
            if not old:
                return None
            if old not in ids:
                ids[old] = new_uuid()
            return ids[old]

        def to_date(v):
            return date.fromisoformat(v) if v else None

        user = db.get(User, user_id)
        profile = data.get("profile") or {}
        if user is not None:
            for f in ("full_name", "cpf_partial", "currency_code", "privacy_mode_default", "onboarding_completed"):
                if f in profile and profile[f] is not None:
                    setattr(user, f, profile[f])

        for a in data.get("accounts", []):
            opening = a.get("opening_balance", a.get("current_balance", 0.0)) or 0.0
            db.add(
                Account(
                    id=remap(a["id"]), user_id=user_id, name=a["name"], institution=a["institution"], role=a["role"],
                    parser_preset=a.get("parser_preset") or "dynamic_csv", custom_mapping_json=a.get("custom_mapping_json"),
                    monthly_limit=a.get("monthly_limit"), opening_balance=opening, current_balance=opening,
                )
            )
        for c in data.get("categories", []):
            db.add(
                Category(
                    id=remap(c["id"]), user_id=user_id, name=c["name"], icon_name=c.get("icon_name") or "Tag",
                    color=c.get("color") or "#737373", monthly_limit=c.get("monthly_limit") or 0.0, is_system=bool(c.get("is_system")),
                )
            )
        db.flush()
        for g in data.get("goals", []):
            db.add(
                Goal(
                    id=remap(g["id"]), user_id=user_id, name=g["name"], target_amount=g["target_amount"],
                    current_amount=g.get("current_amount") or 0.0, deadline=to_date(g.get("deadline")),
                    account_id=remap(g.get("account_id")),
                )
            )
        for r in data.get("categorization_rules", []):
            db.add(
                CategorizationRule(
                    id=remap(r["id"]), user_id=user_id, name=r.get("name"), priority=r.get("priority") or 100,
                    match_field=r["match_field"], match_operator=r["match_operator"], match_value=r["match_value"],
                    target_category_id=remap(r.get("target_category_id")), target_kind=r.get("target_kind") or "expense",
                    is_active=r.get("is_active", True),
                )
            )
        db.flush()
        for p in data.get("paycheck_allocations", []):
            db.add(
                PaycheckAllocation(
                    id=remap(p["id"]), user_id=user_id, label=p["label"], allocation_type=p["allocation_type"], value=p["value"],
                    target_account_id=remap(p.get("target_account_id")), goal_id=remap(p.get("goal_id")),
                    priority_order=p.get("priority_order") or 1,
                )
            )
        txs = data.get("transactions", [])
        for t in txs:
            db.add(
                Transaction(
                    id=remap(t["id"]), user_id=user_id, account_id=remap(t["account_id"]), category_id=remap(t.get("category_id")),
                    external_id=t["external_id"], occurred_at=date.fromisoformat(t["occurred_at"]), amount=t["amount"],
                    raw_description=t["raw_description"], clean_description=t["clean_description"], kind=t["kind"],
                    source_file=t.get("source_file") or "backup", applied_rule_id=remap(t.get("applied_rule_id")),
                    is_manual=bool(t.get("is_manual")),
                )
            )
        db.flush()
        # Vínculos entre lançamentos só depois que todos existem.
        for t in txs:
            if t.get("linked_transaction_id") and t["linked_transaction_id"] in ids:
                tx = db.get(Transaction, ids[t["id"]])
                if tx is not None:
                    tx.linked_transaction_id = ids[t["linked_transaction_id"]]
        recalculate_balances(db, user_id)
        db.commit()
        return {
            "accounts": len(data.get("accounts", [])),
            "categories": len(data.get("categories", [])),
            "transactions": len(txs),
            "rules": len(data.get("categorization_rules", [])),
            "allocations": len(data.get("paycheck_allocations", [])),
            "goals": len(data.get("goals", [])),
        }
