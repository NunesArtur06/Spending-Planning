import json

from fastapi import APIRouter, Depends, File, Form, HTTPException, UploadFile, status
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_owned, get_user
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.domain import Account, User
from app.schemas.finance import (
    CommitStatementRequest,
    CommitStatementResponse,
    ParsePreviewResponse,
    ParserPresetOut,
    PreviewItemOut,
    SyncFolderFileResult,
    SyncLocalFolderResponse,
)
from app.services import ingestion
from app.services.parsers import PARSER_LABELS, StatementParseError, detect_preset
from app.services.parsers.base import normalize_text

router = APIRouter(prefix="/statements", tags=["statements"])

MAX_UPLOAD_BYTES = 15 * 1024 * 1024
SUPPORTED_SUFFIXES = {".csv", ".ofx", ".qfx", ".txt"}


def _to_response(result: ingestion.PreviewResult, account_id: str, filename: str) -> ParsePreviewResponse:
    if result.requires_mapping:
        return ParsePreviewResponse(
            requires_mapping=True,
            headers=result.headers,
            sample_rows=result.sample_rows,
            account_id=account_id,
            source_file=filename,
            parser_used=result.parser_used,
        )
    items = [
        PreviewItemOut(
            external_id=r.parsed.external_id,
            occurred_at=r.parsed.occurred_at,
            amount=r.parsed.amount,
            raw_description=r.parsed.raw_description,
            clean_description=r.parsed.clean_description,
            kind=r.kind,  # type: ignore[arg-type]
            category_id=r.category_id,
            applied_rule_id=r.applied_rule_id,
            source_file=r.parsed.source_file,
            is_duplicate=r.is_duplicate,
        )
        for r in result.rows
    ]
    return ParsePreviewResponse(
        account_id=account_id,
        source_file=filename,
        parser_used=result.parser_used,
        total_parsed=len(items),
        new_count=sum(1 for i in items if not i.is_duplicate and i.kind != "internal_transfer"),
        internal_transfer_count=sum(1 for i in items if not i.is_duplicate and i.kind == "internal_transfer"),
        duplicate_count=sum(1 for i in items if i.is_duplicate),
        items=items,
    )


def _commit_inputs(result: ingestion.PreviewResult) -> list[ingestion.CommitInput]:
    return [
        ingestion.CommitInput(
            external_id=r.parsed.external_id,
            occurred_at=r.parsed.occurred_at,
            amount=r.parsed.amount,
            raw_description=r.parsed.raw_description,
            clean_description=r.parsed.clean_description,
            kind=r.kind,
            category_id=r.category_id,
            applied_rule_id=r.applied_rule_id,
            source_file=r.parsed.source_file,
        )
        for r in result.rows
    ]


@router.get("/parsers", response_model=list[ParserPresetOut])
def list_parsers() -> list[ParserPresetOut]:
    return [ParserPresetOut(key=k, label=v) for k, v in PARSER_LABELS.items()]


@router.post("/parse-preview", response_model=ParsePreviewResponse)
async def parse_preview(
    account_id: str = Form(...),
    custom_mapping: str | None = Form(default=None),
    file: UploadFile = File(...),
    user: User = Depends(get_user),
    db: Session = Depends(get_db),
) -> ParsePreviewResponse:
    account = get_owned(db, Account, account_id, user.id, "Conta")
    mapping_dict: dict | None = None
    if custom_mapping:
        try:
            mapping_dict = json.loads(custom_mapping)
        except json.JSONDecodeError as exc:
            raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail="custom_mapping não é um JSON válido.") from exc

    raw_bytes = await file.read(MAX_UPLOAD_BYTES + 1)
    if len(raw_bytes) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Arquivo maior que 15 MB.")
    if not raw_bytes.strip():
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail="Arquivo vazio.")

    filename = file.filename or "extrato.csv"
    result = ingestion.preview(
        db, user=user, account=account, raw_bytes=raw_bytes, filename=filename, mapping_override=mapping_dict
    )
    # Mapeamento informado e aceito: guardamos na conta para os próximos uploads.
    if mapping_dict and not result.requires_mapping and account.parser_preset == "dynamic_csv":
        account.custom_mapping_json = json.dumps(mapping_dict, ensure_ascii=False)
        db.commit()
    return _to_response(result, account.id, filename)


@router.post("/commit", response_model=CommitStatementResponse)
def commit_statement(
    payload: CommitStatementRequest, user: User = Depends(get_user), db: Session = Depends(get_db)
) -> CommitStatementResponse:
    account = get_owned(db, Account, payload.account_id, user.id, "Conta")
    items = [ingestion.CommitInput(**i.model_dump()) for i in payload.items]
    res = ingestion.commit(db, user_id=user.id, account=account, items=items)
    return CommitStatementResponse(
        inserted_count=len(res.inserted),
        skipped_duplicates=res.skipped,
        paired_transfers=res.paired_transfers,
        checklist_matches=res.checklist_matches,
        account_balance=account.current_balance,
    )


def _match_account(filename: str, raw_bytes: bytes, accounts: list[Account]) -> Account | None:
    """
    Escolhe a conta de destino de um arquivo da pasta monitorada:
    1) nome/instituição da conta aparece no nome do arquivo (o mais específico vence);
    2) senão, a única conta cujo preset bate com o formato detectado.
    """
    fname = normalize_text(filename)
    by_name = [
        a for a in accounts if normalize_text(a.name) in fname or normalize_text(a.institution) in fname
    ]
    if by_name:
        return max(by_name, key=lambda a: len(a.name))
    detected = detect_preset(raw_bytes, filename)
    if detected:
        same_preset = [a for a in accounts if a.parser_preset == detected]
        if len(same_preset) == 1:
            return same_preset[0]
    return None


@router.post("/sync-local-folder", response_model=SyncLocalFolderResponse)
def sync_local_folder(
    user: User = Depends(get_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> SyncLocalFolderResponse:
    if settings.app_mode != "local":
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Sincronização de pasta só existe em APP_MODE=local.")

    folder = settings.resolved_extracts_dir
    folder.mkdir(parents=True, exist_ok=True)
    accounts = list(db.scalars(select(Account).where(Account.user_id == user.id)).all())

    details: list[SyncFolderFileResult] = []
    for path in sorted(p for p in folder.iterdir() if p.is_file() and p.suffix.lower() in SUPPORTED_SUFFIXES):
        raw = path.read_bytes()
        account = _match_account(path.name, raw, accounts)
        if account is None:
            details.append(
                SyncFolderFileResult(
                    filename=path.name,
                    status="skipped",
                    message="Não consegui identificar a conta. Coloque o nome da conta ou do banco no nome do arquivo.",
                )
            )
            continue
        try:
            result = ingestion.preview(db, user=user, account=account, raw_bytes=raw, filename=path.name)
            if result.requires_mapping:
                details.append(
                    SyncFolderFileResult(
                        filename=path.name,
                        status="skipped",
                        account_id=account.id,
                        message="CSV sem mapeamento de colunas. Importe uma vez pela tela de importação.",
                    )
                )
                continue
            res = ingestion.commit(db, user_id=user.id, account=account, items=_commit_inputs(result))
        except StatementParseError as exc:
            db.rollback()
            details.append(SyncFolderFileResult(filename=path.name, status="error", account_id=account.id, message=exc.message))
            continue
        details.append(
            SyncFolderFileResult(
                filename=path.name,
                status="imported",
                account_id=account.id,
                inserted_count=len(res.inserted),
                skipped_duplicates=res.skipped,
            )
        )

    imported = [d for d in details if d.status == "imported"]
    return SyncLocalFolderResponse(
        scanned_dir=str(folder),
        files_processed=len(imported),
        total_inserted=sum(d.inserted_count for d in imported),
        total_duplicates=sum(d.skipped_duplicates for d in imported),
        details=details,
    )
