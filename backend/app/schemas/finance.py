from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

AccountRole = Literal["income_hub", "daily_spending", "credit_card", "savings"]
TransactionKind = Literal["income", "expense", "internal_transfer", "investment", "split_reimbursement"]
RuleField = Literal["description", "amount", "account_id"]
RuleOperator = Literal["contains", "starts_with", "regex", "equals", "gt", "lt"]
AllocationType = Literal["percentage", "fixed_amount", "remainder"]
ParserPreset = Literal["bb_csv", "nubank_account_csv", "nubank_card_csv", "ofx", "dynamic_csv"]
HEX_COLOR = r"^#[0-9a-fA-F]{6}$"


class ErrorOut(BaseModel):
    detail: str


# --- Profile ---
class ProfileOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    email: str
    full_name: str
    cpf_partial: str | None = None
    currency_code: str
    privacy_mode_default: bool
    onboarding_completed: bool
    created_at: datetime


class ProfileUpdate(BaseModel):
    full_name: str | None = Field(default=None, min_length=1, max_length=255)
    cpf_partial: str | None = Field(default=None, max_length=32)
    currency_code: Literal["BRL", "USD", "EUR"] | None = None
    privacy_mode_default: bool | None = None
    onboarding_completed: bool | None = None


# --- Accounts ---
class AccountCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    institution: str = Field(min_length=1, max_length=120)
    role: AccountRole
    parser_preset: ParserPreset = "dynamic_csv"
    custom_mapping_json: str | None = None
    monthly_limit: float | None = Field(default=None, ge=0.0)
    opening_balance: float = 0.0


class AccountUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    institution: str | None = Field(default=None, min_length=1, max_length=120)
    role: AccountRole | None = None
    parser_preset: ParserPreset | None = None
    custom_mapping_json: str | None = None
    monthly_limit: float | None = Field(default=None, ge=0.0)
    opening_balance: float | None = None


class AccountOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    name: str
    institution: str
    role: AccountRole
    parser_preset: str
    custom_mapping_json: str | None = None
    monthly_limit: float | None = None
    opening_balance: float
    current_balance: float


class AccountBalancePoint(BaseModel):
    date: date
    balance: float


# --- Categories ---
class CategoryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    icon_name: str = Field(default="Tag", max_length=64)
    color: str = Field(default="#737373", pattern=HEX_COLOR)
    monthly_limit: float = Field(default=0.0, ge=0.0)


class CategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    icon_name: str | None = Field(default=None, max_length=64)
    color: str | None = Field(default=None, pattern=HEX_COLOR)
    monthly_limit: float | None = Field(default=None, ge=0.0)


class CategoryOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    name: str
    icon_name: str
    color: str
    monthly_limit: float
    is_system: bool


# --- Statements & Ingestion ---
class ParserPresetOut(BaseModel):
    key: str
    label: str


class PreviewItemOut(BaseModel):
    external_id: str
    occurred_at: date
    amount: float
    raw_description: str
    clean_description: str
    kind: TransactionKind
    category_id: str | None = None
    applied_rule_id: str | None = None
    source_file: str
    is_duplicate: bool = False


class ParsePreviewResponse(BaseModel):
    requires_mapping: bool = False
    headers: list[str] = Field(default_factory=list)
    sample_rows: list[list[str]] = Field(default_factory=list)
    account_id: str
    source_file: str
    parser_used: str = ""
    total_parsed: int = 0
    new_count: int = 0
    internal_transfer_count: int = 0
    duplicate_count: int = 0
    items: list[PreviewItemOut] = Field(default_factory=list)


class CommitItemIn(BaseModel):
    external_id: str = Field(min_length=1, max_length=128)
    occurred_at: date
    amount: float
    raw_description: str = Field(max_length=2000)
    clean_description: str = Field(min_length=1, max_length=500)
    kind: TransactionKind
    category_id: str | None = None
    applied_rule_id: str | None = None
    source_file: str = Field(default="upload", max_length=255)


class CommitStatementRequest(BaseModel):
    account_id: str
    items: list[CommitItemIn] = Field(max_length=20000)


class CommitStatementResponse(BaseModel):
    inserted_count: int
    skipped_duplicates: int
    paired_transfers: int = 0
    checklist_matches: int = 0
    account_balance: float


class SyncFolderFileResult(BaseModel):
    filename: str
    status: Literal["imported", "skipped", "error"]
    message: str | None = None
    account_id: str | None = None
    inserted_count: int = 0
    skipped_duplicates: int = 0


class SyncLocalFolderResponse(BaseModel):
    scanned_dir: str
    files_processed: int
    total_inserted: int
    total_duplicates: int
    details: list[SyncFolderFileResult] = Field(default_factory=list)


# --- Transactions ---
class TransactionOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    account_id: str
    category_id: str | None = None
    external_id: str
    occurred_at: date
    amount: float
    raw_description: str
    clean_description: str
    kind: TransactionKind
    source_file: str
    applied_rule_id: str | None = None
    linked_transaction_id: str | None = None
    is_manual: bool = False


class TransactionPageOut(BaseModel):
    total: int
    page: int
    page_size: int
    items: list[TransactionOut]


class TransactionCreate(BaseModel):
    account_id: str
    occurred_at: date
    amount: float
    description: str = Field(min_length=1, max_length=500)
    kind: TransactionKind
    category_id: str | None = None

    @field_validator("amount")
    @classmethod
    def non_zero(cls, v: float) -> float:
        if abs(v) < 0.005:
            raise ValueError("O valor não pode ser zero.")
        return round(v, 2)


class TransactionUpdate(BaseModel):
    category_id: str | None = None
    kind: TransactionKind | None = None
    clean_description: str | None = Field(default=None, min_length=1, max_length=500)
    linked_transaction_id: str | None = None


# --- Rules ---
class RuleBase(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    priority: int = Field(default=100, ge=1)
    match_field: RuleField
    match_operator: RuleOperator
    match_value: str = Field(min_length=1, max_length=255)
    target_category_id: str | None = None
    target_kind: TransactionKind = "expense"
    is_active: bool = True


class RuleCreate(RuleBase):
    apply_retroactively: bool = True


class RuleUpdate(BaseModel):
    name: str | None = Field(default=None, max_length=120)
    priority: int | None = Field(default=None, ge=1)
    match_field: RuleField | None = None
    match_operator: RuleOperator | None = None
    match_value: str | None = Field(default=None, min_length=1, max_length=255)
    target_category_id: str | None = None
    target_kind: TransactionKind | None = None
    is_active: bool | None = None
    apply_retroactively: bool = True


class RuleFromTransaction(BaseModel):
    transaction_id: str
    target_category_id: str | None = None
    target_kind: TransactionKind = "expense"
    match_value: str | None = Field(default=None, max_length=255)


class RuleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    name: str | None = None
    priority: int
    match_field: RuleField
    match_operator: RuleOperator
    match_value: str
    target_category_id: str | None = None
    target_kind: TransactionKind
    is_active: bool


class RuleTestRequest(BaseModel):
    match_field: RuleField
    match_operator: RuleOperator
    match_value: str = Field(min_length=1, max_length=255)


class RuleTestResponse(BaseModel):
    matched_count: int
    matched_transactions: list[TransactionOut]


class RuleReapplyResponse(BaseModel):
    changed_count: int


# --- Goals ---
class GoalCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    target_amount: float = Field(gt=0.0)
    current_amount: float = Field(default=0.0, ge=0.0)
    deadline: date | None = None
    account_id: str | None = None


class GoalUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    target_amount: float | None = Field(default=None, gt=0.0)
    current_amount: float | None = Field(default=None, ge=0.0)
    deadline: date | None = None
    account_id: str | None = None


class GoalOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    name: str
    target_amount: float
    current_amount: float
    deadline: date | None = None
    account_id: str | None = None


# --- Paycheck Allocations ---
class AllocationItemIn(BaseModel):
    label: str = Field(min_length=1, max_length=120)
    allocation_type: AllocationType
    value: float = Field(ge=0.0)
    target_account_id: str | None = None
    goal_id: str | None = None
    priority_order: int = Field(default=1, ge=1)

    @field_validator("value")
    @classmethod
    def pct_range(cls, v: float, info) -> float:
        kind = info.data.get("allocation_type")
        if kind in {"percentage", "remainder"} and v > 100:
            raise ValueError("Percentual deve estar entre 0 e 100.")
        return v


class AllocationOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    label: str
    allocation_type: AllocationType
    value: float
    target_account_id: str | None = None
    goal_id: str | None = None
    priority_order: int


class AllocationsBulkUpdate(BaseModel):
    allocations: list[AllocationItemIn] = Field(max_length=50)


class AllocationSimulateRequest(BaseModel):
    income_amount: float = Field(gt=0.0)


class AllocationSimStepOut(BaseModel):
    id: str
    label: str
    allocation_type: AllocationType
    value: float
    allocated_amount: float
    share_of_income_pct: float
    remaining_after: float
    target_account_id: str | None = None
    goal_id: str | None = None
    priority_order: int


class AllocationSimulateResponse(BaseModel):
    income_amount: float
    total_allocated: float
    unallocated_remainder: float
    steps: list[AllocationSimStepOut]


# --- Paycheck Runs (checklist mensal) ---
class PaycheckRunCreate(BaseModel):
    income_transaction_id: str | None = None
    income_amount: float | None = Field(default=None, gt=0.0)
    income_date: date | None = None
    replace: bool = False


class PaycheckRunItemOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    allocation_id: str | None = None
    label: str
    allocation_type: AllocationType
    value: float
    amount: float
    target_account_id: str | None = None
    goal_id: str | None = None
    priority_order: int
    executed: bool
    matched_transaction_id: str | None = None


class PaycheckRunOut(BaseModel):
    id: str
    month: str
    income_amount: float
    income_date: date
    income_transaction_id: str | None = None
    items: list[PaycheckRunItemOut]
    executed_count: int
    reconciled_count: int


class PaycheckRunItemUpdate(BaseModel):
    executed: bool | None = None
    matched_transaction_id: str | None = None


# --- Dashboard ---
class DashboardKpisOut(BaseModel):
    net_income: float
    real_spend: float
    internal_transfers_excluded: float
    invested_total: float
    savings_rate_pct: float
    daily_burn_rate: float
    weekly_available: float
    daily_accounts_balance: float
    days_left_in_month: int
    uncategorized_count: int


class WaterfallStepOut(BaseModel):
    label: str
    amount: float
    kind: Literal["income", "expense", "surplus"]
    over_budget: bool


class BudgetVarianceOut(BaseModel):
    category_id: str
    name: str
    monthly_limit: float
    spent: float
    remaining: float
    variance_pct: float
    over_budget: bool
    alert: bool


class GoalProgressOut(BaseModel):
    id: str
    name: str
    current_amount: float
    target_amount: float
    progress_pct: float
    deadline: str | None = None
    account_id: str | None = None


class ChecklistStepOut(BaseModel):
    id: str
    label: str
    allocation_type: AllocationType
    value: float
    amount: float
    share_pct: float
    target_account_id: str | None = None
    goal_id: str | None = None
    executed: bool
    reconciled: bool
    matched_transaction_id: str | None = None


class DashboardSummaryOut(BaseModel):
    month: str
    kpis: DashboardKpisOut
    waterfall: list[WaterfallStepOut]
    budget_variance: list[BudgetVarianceOut]
    goals: list[GoalProgressOut]
    paycheck_checklist: list[ChecklistStepOut]
    paycheck_checklist_source: Literal["run", "projection", "none"]
    paycheck_income: float


# --- Backup ---
class RestoreBackupResponse(BaseModel):
    accounts: int
    categories: int
    transactions: int
    rules: int
    allocations: int
    goals: int
