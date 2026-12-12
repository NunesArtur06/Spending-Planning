import uuid
from datetime import date, datetime, timezone

from sqlalchemy import (
    Boolean,
    Date,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    UniqueConstraint,
)
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


def new_uuid() -> str:
    return str(uuid.uuid4())


def utc_now() -> datetime:
    return datetime.now(timezone.utc)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    email: Mapped[str] = mapped_column(String(255), unique=True, nullable=False)
    full_name: Mapped[str] = mapped_column(String(255), nullable=False, default="Usuário Local")
    cpf_partial: Mapped[str | None] = mapped_column(String(32), nullable=True)
    currency_code: Mapped[str] = mapped_column(String(8), nullable=False, default="BRL")
    privacy_mode_default: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    onboarding_completed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)


class Account(Base):
    __tablename__ = "accounts"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    institution: Mapped[str] = mapped_column(String(120), nullable=False)
    role: Mapped[str] = mapped_column(String(32), nullable=False)  # income_hub | daily_spending | credit_card | savings
    parser_preset: Mapped[str] = mapped_column(String(64), nullable=False, default="dynamic_csv")
    custom_mapping_json: Mapped[str | None] = mapped_column(Text, nullable=True)
    monthly_limit: Mapped[float | None] = mapped_column(Float, nullable=True)
    # Saldo informado pelo usuário antes do primeiro lançamento importado.
    opening_balance: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    # Cache derivado: opening_balance + soma dos lançamentos (ver services/balances.py).
    current_balance: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)


class Category(Base):
    __tablename__ = "categories"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    icon_name: Mapped[str] = mapped_column(String(64), nullable=False, default="Tag")
    color: Mapped[str] = mapped_column(String(16), nullable=False, default="#737373")
    monthly_limit: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    is_system: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)


class Transaction(Base):
    __tablename__ = "transactions"
    __table_args__ = (
        UniqueConstraint("user_id", "external_id", name="uq_transactions_user_external_id"),
        Index("ix_transactions_user_occurred", "user_id", "occurred_at"),
    )

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    account_id: Mapped[str] = mapped_column(String(36), ForeignKey("accounts.id", ondelete="CASCADE"), index=True, nullable=False)
    category_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("categories.id", ondelete="SET NULL"), index=True, nullable=True)
    external_id: Mapped[str] = mapped_column(String(128), nullable=False)
    occurred_at: Mapped[date] = mapped_column(Date, index=True, nullable=False)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    raw_description: Mapped[str] = mapped_column(Text, nullable=False)
    clean_description: Mapped[str] = mapped_column(Text, nullable=False)
    kind: Mapped[str] = mapped_column(String(32), nullable=False)  # income | expense | internal_transfer | investment | split_reimbursement
    source_file: Mapped[str] = mapped_column(String(255), nullable=False, default="manual")
    applied_rule_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("categorization_rules.id", ondelete="SET NULL"), nullable=True)
    linked_transaction_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("transactions.id", ondelete="SET NULL"), nullable=True)
    # True quando o usuário editou tipo/categoria à mão: regras retroativas não sobrescrevem.
    is_manual: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    imported_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)


class CategorizationRule(Base):
    __tablename__ = "categorization_rules"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    name: Mapped[str | None] = mapped_column(String(120), nullable=True)
    priority: Mapped[int] = mapped_column(Integer, nullable=False, default=100)
    match_field: Mapped[str] = mapped_column(String(32), nullable=False)  # description | amount | account_id
    match_operator: Mapped[str] = mapped_column(String(32), nullable=False)  # contains | starts_with | regex | equals | gt | lt
    match_value: Mapped[str] = mapped_column(String(255), nullable=False)
    target_category_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("categories.id", ondelete="SET NULL"), nullable=True)
    target_kind: Mapped[str] = mapped_column(String(32), nullable=False, default="expense")
    is_active: Mapped[bool] = mapped_column(Boolean, nullable=False, default=True)


class PaycheckAllocation(Base):
    __tablename__ = "paycheck_allocations"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    allocation_type: Mapped[str] = mapped_column(String(32), nullable=False)  # percentage | fixed_amount | remainder
    value: Mapped[float] = mapped_column(Float, nullable=False)
    target_account_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("accounts.id", ondelete="SET NULL"), nullable=True)
    goal_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("goals.id", ondelete="SET NULL"), nullable=True)
    priority_order: Mapped[int] = mapped_column(Integer, nullable=False, default=1)


class PaycheckRun(Base):
    """Execução mensal do roteador: o salário que caiu e o checklist gerado a partir dele."""

    __tablename__ = "paycheck_runs"
    __table_args__ = (UniqueConstraint("user_id", "month", name="uq_paycheck_runs_user_month"),)

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    month: Mapped[str] = mapped_column(String(7), nullable=False)  # YYYY-MM
    income_amount: Mapped[float] = mapped_column(Float, nullable=False)
    income_date: Mapped[date] = mapped_column(Date, nullable=False)
    income_transaction_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("transactions.id", ondelete="SET NULL"), nullable=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), nullable=False, default=utc_now)


class PaycheckRunItem(Base):
    __tablename__ = "paycheck_run_items"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    run_id: Mapped[str] = mapped_column(String(36), ForeignKey("paycheck_runs.id", ondelete="CASCADE"), index=True, nullable=False)
    allocation_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("paycheck_allocations.id", ondelete="SET NULL"), nullable=True)
    label: Mapped[str] = mapped_column(String(120), nullable=False)
    allocation_type: Mapped[str] = mapped_column(String(32), nullable=False)
    value: Mapped[float] = mapped_column(Float, nullable=False)
    amount: Mapped[float] = mapped_column(Float, nullable=False)
    target_account_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("accounts.id", ondelete="SET NULL"), nullable=True)
    goal_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("goals.id", ondelete="SET NULL"), nullable=True)
    priority_order: Mapped[int] = mapped_column(Integer, nullable=False, default=1)
    # Marcado à mão pelo usuário ("já fiz a transferência").
    executed: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    # Confirmado automaticamente por um lançamento importado do extrato.
    matched_transaction_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("transactions.id", ondelete="SET NULL"), nullable=True)


class Goal(Base):
    __tablename__ = "goals"

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=new_uuid)
    user_id: Mapped[str] = mapped_column(String(36), ForeignKey("users.id", ondelete="CASCADE"), index=True, nullable=False)
    name: Mapped[str] = mapped_column(String(120), nullable=False)
    target_amount: Mapped[float] = mapped_column(Float, nullable=False)
    current_amount: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    deadline: Mapped[date | None] = mapped_column(Date, nullable=True)
    account_id: Mapped[str | None] = mapped_column(String(36), ForeignKey("accounts.id", ondelete="SET NULL"), nullable=True)
