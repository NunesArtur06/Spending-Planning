import io
from datetime import date

from fastapi import APIRouter, Depends, Query
from fastapi.responses import JSONResponse, StreamingResponse
from sqlalchemy.orm import Session

from app.core.auth import CurrentUser, get_current_user
from app.db.seed import ensure_user_seeded
from app.db.session import get_db
from app.services.export_service import ExportService

router = APIRouter(prefix="/export", tags=["export"])
export_service = ExportService()


@router.get("/excel")
def export_excel(
    month: str = Query(
        default_factory=lambda: date.today().strftime("%Y-%m"),
        pattern=r"^\d{4}-\d{2}$",
    ),
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> StreamingResponse:
    ensure_user_seeded(db, current_user.id, current_user.email)
    xlsx_bytes = export_service.generate_excel_bytes(db, current_user.id, month)
    return StreamingResponse(
        io.BytesIO(xlsx_bytes),
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f'attachment; filename="kronoflow-{month}.xlsx"'
        },
    )


@router.get("/portable-backup")
def export_portable_backup(
    current_user: CurrentUser = Depends(get_current_user),
    db: Session = Depends(get_db),
) -> JSONResponse:
    ensure_user_seeded(db, current_user.id, current_user.email)
    payload = export_service.build_portable_backup(db, current_user.id)
    return JSONResponse(
        content=payload,
        headers={
            "Content-Disposition": 'attachment; filename="kronoflow-portable-backup.json"'
        },
    )
