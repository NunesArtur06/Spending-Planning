"""Arquivos enviados (extratos, faturas, comprovantes): upload, download e exclusão."""

import shutil
from pathlib import Path, PurePath

from fastapi import APIRouter, Depends, File, HTTPException, UploadFile, status
from fastapi.responses import FileResponse
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.api.deps import get_user
from app.core.config import Settings, get_settings
from app.db.session import get_db
from app.models.domain import StoredFile, User

router = APIRouter(tags=["arquivos"])

CONTENT_TYPES = {
    "ofx": "application/x-ofx",
    "qfx": "application/x-ofx",
    "csv": "text/csv",
    "txt": "text/plain",
    "pdf": "application/pdf",
    "jpg": "image/jpeg",
    "jpeg": "image/jpeg",
    "png": "image/png",
}
STATEMENT_EXTS = {"ofx", "qfx", "csv", "txt"}


def _user_dir(settings: Settings, user_id: str) -> Path:
    return settings.resolved_files_dir / user_id


def _ext(name: str) -> str:
    return PurePath(name).suffix.lower().lstrip(".")


async def _store_upload(upload: UploadFile, user: User, db: Session, settings: Settings, allowed: set[str]) -> StoredFile:
    name = PurePath(upload.filename or "arquivo").name[:255] or "arquivo"
    ext = _ext(name)
    if ext not in allowed:
        raise HTTPException(
            status_code=status.HTTP_415_UNSUPPORTED_MEDIA_TYPE,
            detail=f"Formato .{ext or '?'} não aceito. Use {', '.join(sorted(e.upper() for e in allowed))}.",
        )
    limit = settings.max_upload_mb * 1024 * 1024
    raw = await upload.read(limit + 1)
    if len(raw) > limit:
        raise HTTPException(status_code=413, detail=f"O arquivo passa do limite de {settings.max_upload_mb} MB.")
    if not raw:
        raise HTTPException(status_code=422, detail="O arquivo está vazio.")

    row = StoredFile(user_id=user.id, name=name, content_type=CONTENT_TYPES[ext], size=len(raw))
    db.add(row)
    db.flush()
    folder = _user_dir(settings, user.id)
    folder.mkdir(parents=True, exist_ok=True)
    (folder / row.id).write_bytes(raw)
    db.commit()
    return row


def _get_file(db: Session, user: User, file_id: str) -> StoredFile:
    row = db.scalar(select(StoredFile).where(StoredFile.id == file_id, StoredFile.user_id == user.id))
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Arquivo não encontrado.")
    return row


def _out(row: StoredFile) -> dict:
    return {"id": row.id, "nome": row.name, "tipo": row.content_type, "tamanho": row.size}


def delete_all_files(db: Session, user_id: str, settings: Settings) -> None:
    for row in db.scalars(select(StoredFile).where(StoredFile.user_id == user_id)):
        db.delete(row)
    db.commit()
    shutil.rmtree(_user_dir(settings, user_id), ignore_errors=True)


@router.post("/files", status_code=status.HTTP_201_CREATED)
async def upload_file(
    file: UploadFile = File(...),
    user: User = Depends(get_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    row = await _store_upload(file, user, db, settings, set(CONTENT_TYPES))
    return _out(row)


@router.get("/files/{file_id}")
def download_file(
    file_id: str,
    user: User = Depends(get_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> FileResponse:
    row = _get_file(db, user, file_id)
    path = _user_dir(settings, user.id) / row.id
    if not path.is_file():
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="O conteúdo do arquivo não está mais disponível.")
    return FileResponse(path, media_type=row.content_type, filename=row.name, content_disposition_type="inline")


@router.delete("/files/{file_id}")
def remove_file(
    file_id: str,
    user: User = Depends(get_user),
    db: Session = Depends(get_db),
    settings: Settings = Depends(get_settings),
) -> dict:
    row = _get_file(db, user, file_id)
    db.delete(row)
    db.commit()
    (_user_dir(settings, user.id) / file_id).unlink(missing_ok=True)
    return {"ok": True}
