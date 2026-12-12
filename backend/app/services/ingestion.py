"""Pipeline de importação: parse -> conciliação -> regras -> deduplicação -> persistência."""

import json
from dataclasses import dataclass, field

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.domain import Account, CategorizationRule, Category, Transaction, User
from app.services.balances import recalculate_balances
from app.services.parsers import MappingRequiredError, get_parser
from app.services.parsers.base import ParsedTransaction
from app.services.parsers.dynamic_csv import DynamicCustomCsvParser
from app.services.paycheck_router import PaycheckRunService
from app.services.reconciler import ReconcilerService
from app.services.rule_engine import RuleEngineService, RuleTarget

reconciler = ReconcilerService()
rule_engine = RuleEngineService()
paycheck_runs = PaycheckRunService()


@dataclass
class PreviewRow:
    parsed: ParsedTransaction
    kind: str
    category_id: str | None
    applied_rule_id: str | None
    is_duplicate: bool


@dataclass
class PreviewResult:
    requires_mapping: bool = False
    headers: list[str] = field(default_factory=list)
    sample_rows: list[list[str]] = field(default_factory=list)
    parser_used: str = ""
    rows: list[PreviewRow] = field(default_factory=list)


@dataclass
class CommitInput:
    external_id: str
    occurred_at: object
    amount: float
    raw_description: str
    clean_description: str
    kind: str
    category_id: str | None
    applied_rule_id: str | None
    source_file: str


@dataclass
class CommitResult:
    inserted: list[Transaction]
    skipped: int
    paired_transfers: int
    checklist_matches: int


def load_mapping(account: Account, override: dict | None) -> dict | None:
    if override is not None:
        return override
    if account.custom_mapping_json:
        try:
            return json.loads(account.custom_mapping_json)
        except json.JSONDecodeError:
            return None
    return None


def preview(
    db: Session,
    *,
    user: User,
    account: Account,
    raw_bytes: bytes,
    filename: str,
    mapping_override: dict | None = None,
) -> PreviewResult:
    # Mapeamento manual enviado pelo usuário: usa sempre o parser genérico, mesmo que a conta
    # tenha outro preset (é o caminho de fuga quando o layout do banco mudou).
    if mapping_override:
        parser = DynamicCustomCsvParser()
    else:
        parser = get_parser(account.parser_preset, filename=filename, raw_bytes=raw_bytes)
    parser_name = type(parser).__name__
    try:
        parsed = parser.parse(
            raw_bytes,
            user_id=user.id,
            account_id=account.id,
            filename=filename,
            custom_mapping=load_mapping(account, mapping_override),
        )
    except MappingRequiredError as exc:
        return PreviewResult(requires_mapping=True, headers=exc.headers, sample_rows=exc.sample_rows, parser_used=parser_name)

    reconciler.apply(parsed, user)
    rules = list(
        db.scalars(
            select(CategorizationRule).where(
                CategorizationRule.user_id == user.id, CategorizationRule.is_active.is_(True)
            )
        ).all()
    )
    ext_ids = [p.external_id for p in parsed]
    existing: set[str] = set()
    # Consulta em blocos para não estourar o limite de parâmetros do SQLite.
    for i in range(0, len(ext_ids), 500):
        chunk = ext_ids[i : i + 500]
        existing.update(
            db.scalars(
                select(Transaction.external_id).where(
                    Transaction.user_id == user.id, Transaction.external_id.in_(chunk)
                )
            ).all()
        )

    rows: list[PreviewRow] = []
    seen: set[str] = set()
    for p in parsed:
        is_dup = p.external_id in existing or p.external_id in seen
        seen.add(p.external_id)
        res = rule_engine.evaluate(
            rules,
            RuleTarget(description=p.clean_description, amount=p.amount, account_id=account.id),
            current_kind=p.suggested_kind,
        )
        rows.append(
            PreviewRow(
                parsed=p,
                kind=res.kind or p.suggested_kind,
                category_id=res.category_id,
                applied_rule_id=res.applied_rule_id,
                is_duplicate=is_dup,
            )
        )
    return PreviewResult(parser_used=parser_name, rows=rows)


def commit(db: Session, *, user_id: str, account: Account, items: list[CommitInput]) -> CommitResult:
    ext_ids = [i.external_id for i in items]
    existing: set[str] = set()
    for i in range(0, len(ext_ids), 500):
        existing.update(
            db.scalars(
                select(Transaction.external_id).where(
                    Transaction.user_id == user_id, Transaction.external_id.in_(ext_ids[i : i + 500])
                )
            ).all()
        )

    # Ignora category_id de outro usuário ou inexistente (o payload vem do cliente).
    valid_categories = set(db.scalars(select(Category.id).where(Category.user_id == user_id)).all())

    inserted: list[Transaction] = []
    skipped = 0
    for item in items:
        if item.external_id in existing:
            skipped += 1
            continue
        existing.add(item.external_id)
        category_id = item.category_id if item.kind == "expense" and item.category_id in valid_categories else None
        tx = Transaction(
            user_id=user_id,
            account_id=account.id,
            category_id=category_id,
            external_id=item.external_id,
            occurred_at=item.occurred_at,
            amount=round(float(item.amount), 2),
            raw_description=item.raw_description,
            clean_description=item.clean_description,
            kind=item.kind,
            source_file=item.source_file,
            applied_rule_id=item.applied_rule_id,
        )
        db.add(tx)
        inserted.append(tx)
    db.flush()

    paired = reconciler.pair_cross_account(db, user_id, inserted)
    db.flush()
    paycheck_runs.maybe_create_from_income(db, user_id, inserted)
    matches = paycheck_runs.auto_match_open_runs(db, user_id)
    recalculate_balances(db, user_id)  # pares podem envolver outras contas; recalcular tudo é barato
    db.commit()
    db.refresh(account)
    return CommitResult(inserted=inserted, skipped=skipped, paired_transfers=paired, checklist_matches=matches)
