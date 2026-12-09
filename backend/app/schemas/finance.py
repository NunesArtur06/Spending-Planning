from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


AccountRole = Literal["income_hub", "daily_spending", "credit_card", "savings"]
TransactionKind = Literal["income", "expense", "internal_transfer", "investment", "split_reimbursement"]
RuleField = Literal["description", "amount", "account_id"]
RuleOperator = Literal["contains", "starts_with", "regex", "equals"]
AllocationType = Literal["percentage", "fixed_amount", "remainder"]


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
    currency_code: str | None = Field(default=None, min_length=3, max_length=8)
    privacy_mode_default: bool | None = None
    onboarding_completed: bool | None = None


# --- Accounts ---
class AccountCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    institution: str = Field(min_length=1, max_length=120)
    role: AccountRole
    parser_preset: str = "dynamic_csv"
    custom_mapping_json: str | None = None
    monthly_limit: float | None = None
    current_balance: float = 0.0


class AccountUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    institution: str | None = Field(default=None, min_length=1, max_length=120)
    role: AccountRole | None = None
    parser_preset: str | None = None
    custom_mapping_json: str | None = None
    monthly_limit: float | None = None
    current_balance: float | None = None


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
    current_balance: float


# --- Categories ---
class CategoryCreate(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    icon_name: str = "Tag"
    color: str = "#737373"
    monthly_limit: float = Field(default=0.0, ge=0.0)


class CategoryUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=1, max_length=120)
    icon_name: str | None = None
    color: str | None = None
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
    total_parsed: int = 0
    new_count: int = 0
    internal_transfer_count: int = 0
    duplicate_count: int = 0
    items: list[PreviewItemOut] = Field(default_factory=list)


class CommitItemIn(BaseModel):
    external_id: str
    occurred_at: date
    amount: float
    raw_description: str
    clean_description: str
    kind: TransactionKind
    category_id: str | None = None
    applied_rule_id: str | None = None
    source_file: str = "upload"


class CommitStatementRequest(BaseModel):
    account_id: str
    items: list[CommitItemIn]


class CommitStatementResponse(BaseModel):
    inserted_count: int
    skipped_duplicates: int
    account_balance: float


class SyncFolderFileResult(BaseModel):
    filename: str
    account_id: str
    inserted_count: int
    skipped_duplicates: int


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


class TransactionPageOut(BaseModel):
    total: int
    page: int
    page_size: int
    items: list[TransactionOut]


class TransactionUpdate(BaseModel):
    category_id: str | None = None
    kind: TransactionKind | None = None
    clean_description: str | None = None
    linked_transaction_id: str | None = None


# --- Rules ---
class RuleCreate(BaseModel):
    priority: int = Field(default=100, ge=1)
    match_field: RuleField
    match_operator: RuleOperator
    match_value: str = Field(min_length=1, max_length=255)
    target_category_id: str | None = None
    target_kind: TransactionKind = "expense"
    apply_retroactively: bool = True


class RuleOut(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    user_id: str
    priority: int
    match_field: RuleField
    match_operator: RuleOperator
    match_value: str
    target_category_id: str | None = None
    target_kind: TransactionKind


class RuleTestRequest(BaseModel):
    match_field: RuleField
    match_operator: RuleOperator
    match_value: str = Field(min_length=1, max_length=255)


class RuleTestResponse(BaseModel):
    matched_count: int
    matched_transactions: list[TransactionOut]


# --- Paycheck Allocations ---
class AllocationItemIn(BaseModel):
    label: str = Field(min_length=1, max_length=120)
    allocation_type: AllocationType
    value: float = Field(ge=0.0)
    target_account_id: str | None = None
    goal_id: str | None = None
    priority_order: int = Field(default=1, ge=1)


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
    allocations: list[AllocationItemIn]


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


# --- Dashboard ---
class DashboardKpisOut(BaseModel):
    net_income: float
    real_spend: float
    internal_transfers_excluded: float
    invested_total: float
    savings_rate_pct: float
    daily_burn_rate: float
    weekly_available: float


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


class GoalProgressOut(BaseModel):
    id: str
    name: str
    current_amount: float
    target_amount: float
    progress_pct: float
    deadline: str | None = None


class ChecklistStepOut(BaseModel):
    id: str
    label: str
    allocation_type: AllocationType
    value: float
    amount: float
    share_pct: float
    target_account_id: str | None = None
    goal_id: str | None = None
    reconciled: bool


class DashboardSummaryOut(BaseModel):
    month: str
    kpis: DashboardKpisOut
    waterfall: list[WaterfallStepOut]
    budget_variance: list[BudgetVarianceOut]
    goals: list[GoalProgressOut]
    paycheck_checklist: list[ChecklistStepOut]
