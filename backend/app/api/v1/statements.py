import json

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core.auth import CurrentUser, get_current_user
from app.core.config import Settings, get_settings
from app.db.seed import ensure_user_seeded
from app.db.session import get_db
from app.models.domain import Account, CategorizationRule, Transaction, User
from app.schemas.finance import (
    CommitItemIn,
    CommitStatementRequest,
    CommitStatementResponse,
    ParsePreviewResponse,
    PreviewItemOut,
    SyncFolderFileResult,
    SyncLocalFolderResponse,
)
from app.services.parsers import MappingRequiredError, get_parser
from app.services.reconciler import ReconcilerService
from app.services.rule_engine import RuleEngineService, RuleTarget

router = APIRouter(prefix="/statements", tags=["statements"])

reconciler = ReconcilerService()
rule_engine = RuleEngineService()


def _parse_and_classify(
    *,
    db: Session,
    user: User,
    account: Account,
    raw_bytes: bytes,
    filename: str,
    mapping_override: dict | None,
) -> ParsePreviewResponse:
    mapping = mapping_override
    if mapping is None and account.custom_mapping_json:
        try:
            mapping = json.loads(account.custom_mapping_json)
        except json.JSONDecodeError:
            mapping = None

    parser = get_parser(account.parser_preset, filename=filename)
    try:
        parsed = parser.parse(
            raw_bytes,
            user_id=user.id,
            account_id=account.id,
            filename=filename,
            custom_mapping=mapping,
        )
    except MappingRequiredError as exc:
        return ParsePreviewResponse(
            requires_mapping=True,
            headers=exc.headers,
            sample_rows=exc.sample_rows,
            account_id=account.id,
            source_file=filename,
        )

    reconciler.apply(parsed, user)

    rules = db.scalars(
        select(CategorizationRule).where(CategorizationRule.user_id == user.id)
    ).all()
    existing_ext_ids = set(
        db.scalars(
            select(Transaction.external_id).where(Transaction.user_id == user.id)
        ).all()
    )

    items: list[PreviewItemOut] = []
    seen_in_file: set[str] = set()
    dup_count = 0
    internal_count = 0
    new_count = 0

    for row in parsed:
        is_dup = row.external_id in existing_ext_ids or row.external_id in seen_in_file
        seen_in_file.add(row.external_id)

        eval_res = rule_engine.evaluate(
            rules,
            RuleTarget(
                description=row.clean_description,
                amount=row.amount,
                account_id=account.id,
            ),
            current_kind=row.suggested_kind,
        )

        final_kind = eval_res.kind or row.suggested_kind
        if is_dup:
            dup_count += 1
        elif final_kind == "internal_transfer":
            internal_count += 1
        else:
            new_count += 1

        items.append(
            PreviewItemOut(
                external_id=row.external_id,
                occurred_at=row.occurred_at,
                amount=row.amount,
                raw_description=row.raw_description,
                clean_description=row.clean_description,
                kind=final_kind,  # type: ignore[arg-type]
                category_id=eval_res.category_id,
                applied_rule_id=eval_res.applied_rule_id,
                source_file=row.source_file,
                is_duplicate=is_dup,
            )
        )

    return ParsePreviewResponse(
        requires_mapping=False,
        account_id=account.id,
        source_file=filename,
        total_parsed=len(items),
        new_count=new_count,
        internal_transfer_count=internal_count,
        duplicate_count=dup_count,
        items=items,
    )


def _persist_items(
    db: Session,
    user_id: str,
    account: Account,
    items: list[CommitItemIn],
) -> tuple[int, int]:
    existing_ext_ids = set(
        db.scalars(
            select(Transaction.external_id).where(Transaction.user_id == user_id)
        ).all()
    )

    inserted = 0
    skipped = 0
    balance_delta = 0.0

    for item in items:
        if item.external_id in existing_ext_ids:
            skipped += 1
            continue
        existing_ext_ids.add(item.external_id)

        tx = Transaction(
            user_id=user_id,
            account_id=account.id,
            category_id=item.category_id if item.kind == "expense" else None,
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
        inserted += 1
        balance_delta += float(item.amount)

    account.current_balance = round(float(account.current_balance) + balance_delta, 2)
    db.commit()
    db.refresh(account)
    return inserted, skipped


@router.post("/parse-preview", response_model=ParsePreviewResponse)
async def parse_preview(
    account_id: str = Form(...),
    custom_mapping: str | None = Form(default=None),
    file: UploadFile = File(...),
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> ParsePreviewResponse:
    user = ensure_user_seeded(db, current_user.id, current_user.email)
    account = db.scalar(
        select(Account).where(Account.id == account_id, Account.user_id == user.id)
    )
    if account is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    mapping_dict: dict | None = None
    if custom_mapping:
        try:
            mapping_dict = json.loads(custom_mapping)
        except json.JSONDecodeError as exc:
            raise HTTPException(
                status_code=status.HTTP_400_BAD_REQUEST,
                detail="Invalid JSON in custom_mapping.",
            ) from exc

    raw_bytes = await file.read()
    return _parse_and_classify(
        db=db,
        user=user,
        account=account,
        raw_bytes=raw_bytes,
        filename=file.filename or "statement.csv",
        mapping_override=mapping_dict,
    )


@router.post("/commit", response_model=CommitStatementResponse)
def commit_statement(
    payload: CommitStatementRequest,
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> CommitStatementResponse:
    ensure_user_seeded(db, current_user.id, current_user.email)
    account = db.scalar(
        select(Account).where(
            Account.id == payload.account_id, Account.user_id == current_user.id
        )
    )
    if account is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Account not found.")

    inserted, skipped = _persist_items(db, current_user.id, account, payload.items)
    return CommitStatementResponse(
        inserted_count=inserted,
        skipped_duplicates=skipped,
        account_balance=account.current_balance,
    )


@router.post("/sync-local-folder", response_model=SyncLocalFolderResponse)
def sync_local_folder(
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> SyncLocalFolderResponse:
    if settings.app_mode != "local":
        raise HTTPException(
            status_code=status.HTTP_403_FORBIDDEN,
            detail="Local folder sync is only available in APP_MODE=local.",
        )

    user = ensure_user_seeded(db, current_user.id, current_user.email)
    folder = settings.resolved_extracts_dir
    if not folder.exists():
        folder.mkdir(parents=True, exist_ok=True)
        return SyncLocalFolderResponse(
            scanned_dir=str(folder),
            files_processed=0,
            total_inserted=0,
            total_duplicates=0,
        )

    accounts = db.scalars(select(Account).where(Account.user_id == user.id)).all()
    if not accounts:
        return SyncLocalFolderResponse(
            scanned_dir=str(folder),
            files_processed=0,
            total_inserted=0,
            total_duplicates=0,
        )

    default_acc = accounts[0]
    details: list[SyncFolderFileResult] = []
    total_inserted = 0
    total_duplicates = 0

    for path in sorted(folder.iterdir()):
        if not path.is_file() or path.suffix.lower() not in {".csv", ".ofx", ".qfx"}:
            continue

        fname_lower = path.name.lower()
        target_acc = default_acc
        for acc in accounts:
            if acc.institution.lower() in fname_lower or acc.name.lower() in fname_lower:
                target_acc = acc
                break

        preview = _parse_and_classify(
            db=db,
            user=user,
            account=target_acc,
            raw_bytes=path.read_bytes(),
            filename=path.name,
            mapping_override=None,
        )
        if preview.requires_mapping:
            continue

        commit_items = [
            CommitItemIn(
                external_id=it.external_id,
                occurred_at=it.occurred_at,
                amount=it.amount,
                raw_description=it.raw_description,
                clean_description=it.clean_description,
                kind=it.kind,
                category_id=it.category_id,
                applied_rule_id=it.applied_rule_id,
                source_file=it.source_file,
            )
            for it in preview.items
        ]
        inserted, skipped = _persist_items(db, user.id, target_acc, commit_items)
        total_inserted += inserted
        total_duplicates += skipped
        details.append(
            SyncFolderFileResult(
                filename=path.name,
                account_id=target_acc.id,
                inserted_count=inserted,
                skipped_duplicates=skipped,
            )
        )

    return SyncLocalFolderResponse(
        scanned_dir=str(folder),
        files_processed=len(details),
        total_inserted=total_inserted,
        total_duplicates=total_duplicates,
        details=details,
    )
