"""Leitura e gravação do estado do site (registros JSON validados por tipo)."""

import json
import re
from typing import Any

from pydantic import BaseModel, ValidationError
from sqlalchemy import delete, func, select
from sqlalchemy.orm import Session

from app.models.domain import Record, utc_now
from app.schemas.state import (
    ALL_KINDS,
    LIST_KINDS,
    MAP_KINDS,
    MONTH_KEYED,
    SETTINGS_ID,
    SETTINGS_KIND,
    ChangesIn,
    StateIn,
    UserSettings,
)
from app.services.defaults import DEFAULT_CATEGORIES, DEFAULT_SETTINGS, SYSTEM_CATEGORY_IDS

_MONTH = re.compile(r"^\d{4}-\d{2}$")


class StoreError(ValueError):
    """Dados recusados pela validação. A mensagem é mostrada ao usuário."""


def _describe(exc: ValidationError) -> str:
    parts = []
    for err in exc.errors()[:3]:
        loc = ".".join(str(x) for x in err.get("loc", ()) if x != "__root__")
        msg = err.get("msg", "valor inválido").removeprefix("Value error, ")
        parts.append(f"{loc}: {msg}" if loc else msg)
    return "; ".join(parts)


def _dump(model: BaseModel) -> str:
    return json.dumps(model.model_dump(mode="json"), ensure_ascii=False, separators=(",", ":"))


def validate_list_item(kind: str, item: Any) -> tuple[str, str]:
    if not isinstance(item, dict):
        raise StoreError(f"{kind}: cada registro deve ser um objeto.")
    try:
        model = LIST_KINDS[kind].model_validate(item)
    except ValidationError as exc:
        raise StoreError(f"{kind} {item.get('id', '?')}: {_describe(exc)}") from exc
    return model.id, _dump(model)  # type: ignore[attr-defined]


def validate_map_item(kind: str, key: Any, value: Any) -> tuple[str, str]:
    if not isinstance(key, str) or not key or len(key) > 160:
        raise StoreError(f"{kind}: chave inválida.")
    if kind in MONTH_KEYED and not _MONTH.match(key):
        raise StoreError(f"{kind} {key}: a chave deve ser um mês no formato AAAA-MM.")
    try:
        model = MAP_KINDS[kind].model_validate(value)
    except ValidationError as exc:
        raise StoreError(f"{kind} {key}: {_describe(exc)}") from exc
    return key, _dump(model)


def validate_settings(value: Any) -> str:
    if not isinstance(value, dict):
        raise StoreError("settings: deve ser um objeto.")
    try:
        return _dump(UserSettings.model_validate(value))
    except ValidationError as exc:
        raise StoreError(f"settings: {_describe(exc)}") from exc


def _check_kind(kind: str) -> None:
    if kind not in LIST_KINDS and kind not in MAP_KINDS:
        raise StoreError(f"Tipo de registro desconhecido: {kind}.")


def _max_seq(db: Session, user_id: str) -> int:
    return db.scalar(select(func.max(Record.seq)).where(Record.user_id == user_id)) or 0


def _upsert(db: Session, user_id: str, kind: str, rid: str, data: str, seq: int) -> bool:
    """Grava um registro; devolve True quando ele foi criado (e consumiu o número de ordem)."""
    row = db.get(Record, (user_id, kind, rid))
    if row is None:
        db.add(Record(user_id=user_id, kind=kind, id=rid, data=data, seq=seq))
        return True
    if row.data != data:
        row.data = data
        row.updated_at = utc_now()
    return False


def ensure_defaults(db: Session, user_id: str) -> None:
    """Cria preferências e categorias padrão para um usuário que ainda não tem nenhuma."""
    has_settings = db.get(Record, (user_id, SETTINGS_KIND, SETTINGS_ID)) is not None
    has_cats = db.scalar(select(Record.id).where(Record.user_id == user_id, Record.kind == "categories").limit(1))
    if has_settings and has_cats:
        return
    seq = _max_seq(db, user_id)
    if not has_settings:
        db.add(Record(user_id=user_id, kind=SETTINGS_KIND, id=SETTINGS_ID, data=validate_settings(DEFAULT_SETTINGS), seq=seq + 1))
        seq += 1
    if not has_cats:
        for cat in DEFAULT_CATEGORIES:
            rid, data = validate_list_item("categories", cat)
            seq += 1
            db.add(Record(user_id=user_id, kind="categories", id=rid, data=data, seq=seq))
    db.commit()


def load_state(db: Session, user_id: str) -> dict[str, Any]:
    collections: dict[str, Any] = {k: [] for k in LIST_KINDS} | {k: {} for k in MAP_KINDS}
    settings: dict[str, Any] = dict(DEFAULT_SETTINGS)
    rows = db.execute(select(Record.kind, Record.id, Record.data).where(Record.user_id == user_id).order_by(Record.kind, Record.seq, Record.id))
    for kind, rid, data in rows:
        value = json.loads(data)
        if kind == SETTINGS_KIND:
            settings = value
        elif kind in LIST_KINDS:
            collections[kind].append(value)
        elif kind in MAP_KINDS:
            collections[kind][rid] = value
    return {"settings": settings, "collections": collections}


def apply_changes(db: Session, user_id: str, changes: ChangesIn) -> dict[str, int]:
    """Valida tudo antes de gravar; grava numa única transação."""
    prepared: list[tuple[str, str, str]] = []
    if changes.settings is not None:
        prepared.append((SETTINGS_KIND, SETTINGS_ID, validate_settings(changes.settings)))
    for kind, items in changes.upserts.items():
        _check_kind(kind)
        for item in items:
            if kind in LIST_KINDS:
                rid, data = validate_list_item(kind, item)
            else:
                if not isinstance(item, dict) or "id" not in item:
                    raise StoreError(f"{kind}: cada item deve ter 'id' e 'value'.")
                rid, data = validate_map_item(kind, item["id"], item.get("value"))
            prepared.append((kind, rid, data))

    removals: list[tuple[str, str]] = []
    for kind, ids in changes.deletes.items():
        _check_kind(kind)
        for rid in ids:
            if kind == "categories" and rid in SYSTEM_CATEGORY_IDS:
                raise StoreError(f"A categoria '{rid}' é usada pelo sistema e não pode ser excluída.")
            removals.append((kind, rid))

    seq = _max_seq(db, user_id) + 1
    for kind, rid, data in prepared:
        if _upsert(db, user_id, kind, rid, data, seq):
            seq += 1
    deleted = 0
    for kind, rid in removals:
        row = db.get(Record, (user_id, kind, rid))
        if row is not None:
            db.delete(row)
            deleted += 1
    db.commit()
    return {"saved": len(prepared), "deleted": deleted}


def replace_state(db: Session, user_id: str, state: StateIn) -> dict[str, int]:
    """Substitui todos os registros do usuário (dados de exemplo ou restauração de backup)."""
    prepared: list[tuple[str, str, str]] = [
        (SETTINGS_KIND, SETTINGS_ID, validate_settings(state.settings if state.settings is not None else DEFAULT_SETTINGS))
    ]
    seen: set[tuple[str, str]] = set()
    for kind, value in state.collections.items():
        if kind not in ALL_KINDS:
            continue
        if kind in LIST_KINDS:
            if not isinstance(value, list):
                raise StoreError(f"{kind}: era esperada uma lista.")
            pairs = [validate_list_item(kind, item) for item in value]
        else:
            if not isinstance(value, dict):
                raise StoreError(f"{kind}: era esperado um objeto.")
            pairs = [validate_map_item(kind, k, v) for k, v in value.items()]
        for rid, data in pairs:
            if (kind, rid) in seen:
                raise StoreError(f"{kind}: identificador repetido '{rid}'.")
            seen.add((kind, rid))
            prepared.append((kind, rid, data))

    if not any(k == "categories" for k, _, _ in prepared):
        prepared += [("categories", *validate_list_item("categories", c)) for c in DEFAULT_CATEGORIES]
    cat_ids = {rid for k, rid, _ in prepared if k == "categories"}
    missing = SYSTEM_CATEGORY_IDS - cat_ids
    for cat in DEFAULT_CATEGORIES:
        if cat["id"] in missing:
            prepared.append(("categories", *validate_list_item("categories", cat)))

    db.execute(delete(Record).where(Record.user_id == user_id))
    now = utc_now()
    db.add_all(Record(user_id=user_id, kind=k, id=rid, data=data, seq=i, updated_at=now) for i, (k, rid, data) in enumerate(prepared, 1))
    db.commit()
    return {"saved": len(prepared)}


def clear_state(db: Session, user_id: str) -> None:
    db.execute(delete(Record).where(Record.user_id == user_id))
    db.commit()
    ensure_defaults(db, user_id)
