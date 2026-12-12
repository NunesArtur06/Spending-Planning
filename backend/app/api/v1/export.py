import json
from datetime import date

from fastapi import (
    APIRouter,
    Depends,
    File,
    HTTPException,
    Query,
    Response,
    UploadFile,
    status,
)
from fastapi.responses import JSONResponse
from sqlalchemy.orm import Session

from app.api.deps import get_user
from app.db.session import get_db
from app.models.domain import User
from app.schemas.finance import RestoreBackupResponse
from app.services.export_service import ExportService

router = APIRouter(prefix="/export", tags=["export"])
export_service = ExportService()
MAX_BACKUP_BYTES = 50 * 1024 * 1024


@router.get("/excel")
def export_excel(
    month: str = Query(default_factory=lambda: date.today().strftime("%Y-%m"), pattern=r"^\d{4}-(0[1-9]|1[0-2])$"),
    user: User = Depends(get_user),
    db: Session = Depends(get_db),
) -> Response:
    return Response(
        content=export_service.generate_excel_bytes(db, user.id, month),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={"Content-Disposition": f'attachment; filename="financas-{month}.xlsx"'},
    )


@router.get("/portable-backup")
def export_portable_backup(user: User = Depends(get_user), db: Session = Depends(get_db)) -> JSONResponse:
    stamp = date.today().isoformat()
    return JSONResponse(
        content=export_service.build_portable_backup(db, user.id),
        headers={"Content-Disposition": f'attachment; filename="financas-backup-{stamp}.json"'},
    )


@router.post("/portable-backup/restore", response_model=RestoreBackupResponse)
async def restore_portable_backup(
    file: UploadFile = File(...), user: User = Depends(get_user), db: Session = Depends(get_db)
) -> RestoreBackupResponse:
    """Substitui todos os dados atuais pelo backup enviado."""
    raw = await file.read(MAX_BACKUP_BYTES + 1)
    if len(raw) > MAX_BACKUP_BYTES:
        raise HTTPException(status_code=status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, detail="Backup maior que 50 MB.")
    try:
        data = json.loads(raw.decode("utf-8-sig"))
        counts = export_service.restore_portable_backup(db, user.id, data)
    except (json.JSONDecodeError, UnicodeDecodeError, ValueError, KeyError, TypeError) as exc:
        db.rollback()
        raise HTTPException(status_code=status.HTTP_422_UNPROCESSABLE_ENTITY, detail=f"Backup inválido: {exc}") from exc
    return RestoreBackupResponse(**counts)
