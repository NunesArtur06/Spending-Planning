"""
Desfazer uma importação.

Ao confirmar uma importação, o backend guarda um diário com a versão de cada registro antes e
depois da gravação (journal_for / save_journal). Para desfazer:

- registro criado pela importação: é removido, a menos que algo criado depois dependa dele
  (por exemplo, um lançamento manual numa conta que a importação criou); nesse caso ele fica;
- registro que já existia e foi alterado (lançamento conciliado, aplicação atualizada, cartão com
  datas novas): volta à versão anterior. Se a pessoa mexeu nele depois da importação, só os campos
  que a importação mudou são revertidos; o resto das edições é mantido;
- o histórico de atividades nunca é apagado: a importação continua registrada e o desfazer
  ganha uma linha própria.

Importar e desfazer em seguida deixa os registros exatamente como estavam antes, exceto pelo
histórico de atividades.
"""

import hashlib
import json
from typing import Any

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.domain import Record, utc_now
from app.schemas.state import LIST_KINDS, MAP_KINDS, SETTINGS_ID, SETTINGS_KIND
from app.services.store import (
    StoreError,
    _max_seq,
    validate_list_item,
    validate_map_item,
    validate_settings,
)

JOURNAL_KIND = "_import_journal"  # não é uma coleção do site: load_state ignora e o site não consegue gravar
APPEND_ONLY = {"audit"}

KIND_LABEL = {
    "transactions": ("lançamento", "lançamentos"),
    "accounts": ("conta", "contas"),
    "cards": ("cartão", "cartões"),
    "categories": ("categoria", "categorias"),
    "series": ("recorrência", "recorrências"),
    "assets": ("aplicação", "aplicações"),
    "inv_movs": ("movimentação de investimento", "movimentações de investimento"),
    "docs": ("documento", "documentos"),
    "imports": ("registro de importação", "registros de importação"),
    "rules": ("contador de regra", "contadores de regras"),
    SETTINGS_KIND: ("preferência", "preferências"),
}
_MISSING = object()


class UndoError(Exception):
    def __init__(self, message: str, status: int = 400) -> None:
        super().__init__(message)
        self.message, self.status = message, status


def _h(*parts: Any) -> str:
    return hashlib.sha1("|".join(str(p) for p in parts).encode()).hexdigest()


# ---------------------------------------------------------------------------
# Diário
# ---------------------------------------------------------------------------


def _targets(changes: dict) -> list[tuple[str, str]]:
    out = []
    if changes.get("settings") is not None:
        out.append((SETTINGS_KIND, SETTINGS_ID))
    for kind, items in (changes.get("upserts") or {}).items():
        for item in items:
            if isinstance(item, dict) and item.get("id") is not None:
                out.append((kind, str(item["id"])))
    for kind, ids in (changes.get("deletes") or {}).items():
        out.extend((kind, str(i)) for i in ids)
    return out


def snapshot_before(db: Session, user_id: str, changes: dict) -> dict[tuple[str, str], str | None]:
    """Versão de cada registro que a importação vai tocar, antes da gravação (None = ainda não existia)."""
    before = {}
    for kind, rid in _targets(changes):
        row = db.get(Record, (user_id, kind, rid))
        before[(kind, rid)] = row.data if row is not None else None
    return before


def save_journal(db: Session, user_id: str, import_id: str, meta: dict, before: dict[tuple[str, str], str | None]) -> int:
    """Grava o diário depois da importação: só os registros que de fato mudaram."""
    entries = []
    for (kind, rid), old in before.items():
        row = db.get(Record, (user_id, kind, rid))
        new = row.data if row is not None else None
        if old != new:
            entries.append({"kind": kind, "id": rid, "antes": old, "depois": new})
    data = json.dumps({**meta, "entradas": entries}, ensure_ascii=False, separators=(",", ":"))
    db.add(Record(user_id=user_id, kind=JOURNAL_KIND, id=import_id, data=data, seq=_max_seq(db, user_id) + 1))
    db.commit()
    return len(entries)


def has_journal(db: Session, user_id: str, import_id: str) -> bool:
    return db.get(Record, (user_id, JOURNAL_KIND, import_id)) is not None


# ---------------------------------------------------------------------------
# Plano
# ---------------------------------------------------------------------------


def _load(data: str | None) -> Any:
    return json.loads(data) if data is not None else None


def _revert(before: Any, after: Any, current: Any) -> tuple[Any, list[str]]:
    """
    Desfaz no registro atual só o que a importação mudou (before -> after).
    Devolve (registro revertido, campos mantidos porque foram editados depois da importação).
    """
    if current == after:
        return before, []
    if not (isinstance(before, dict) and isinstance(after, dict) and isinstance(current, dict)):
        return current, ["valor"]
    out, kept = dict(current), []
    for key in set(before) | set(after):
        b, a, c = before.get(key, _MISSING), after.get(key, _MISSING), current.get(key, _MISSING)
        if a == b:
            continue  # a importação não mexeu neste campo
        if c == a:
            if b is _MISSING:
                out.pop(key, None)
            else:
                out[key] = b
        elif key in ("hist", "vals") and isinstance(c, list) and isinstance(a, list):
            added = [x for x in a if not isinstance(b, list) or x not in b]
            out[key] = [x for x in c if x not in added]  # tira só as linhas (histórico, valores do ativo) que a importação incluiu
        else:
            kept.append(key)
    return out, sorted(kept)


def _label(kind: str, rec: Any) -> str:
    if not isinstance(rec, dict):
        return kind
    if kind == "transactions":
        v = rec.get("v")
        valor = f"R$ {abs(v):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".") if isinstance(v, (int, float)) else ""
        d = rec.get("d") or ""
        data = f"{d[8:10]}/{d[5:7]}/{d[:4]}" if len(d) == 10 else d
        return " · ".join(x for x in (data, rec.get("desc") or "", ("−" if (v or 0) < 0 else "+") + valor if valor else "") if x)
    if kind == "imports":
        return rec.get("arq") or rec.get("id", "")
    if kind == "inv_movs":
        return f"{rec.get('d', '')} · {rec.get('tipo', '')} · R$ {rec.get('v', 0)}"
    return rec.get("nome") or rec.get("arq") or rec.get("id", "")


def _validate(kind: str, rid: str, value: Any) -> str:
    if kind == SETTINGS_KIND:
        return validate_settings(value)
    if kind in LIST_KINDS:
        return validate_list_item(kind, value)[1]
    if kind in MAP_KINDS:
        return validate_map_item(kind, rid, value)[1]
    raise StoreError(f"Tipo de registro desconhecido: {kind}.")


def plan(db: Session, user_id: str, import_id: str) -> dict:
    """Calcula o que o desfazer faria, sem gravar nada."""
    jrow = db.get(Record, (user_id, JOURNAL_KIND, import_id))
    if jrow is None:
        imp = db.get(Record, (user_id, "imports", import_id))
        if imp is None:
            raise UndoError("Importação não encontrada ou já desfeita.", 404)
        raise UndoError(
            "O app não guardou como os dados estavam antes desta importação (ela foi feita antes de existir a opção "
            "de desfazer ou veio de um backup restaurado), então não dá para desfazê-la automaticamente.",
            409,
        )
    journal = json.loads(jrow.data)

    current: dict[tuple[str, str], str | None] = {}
    for e in journal["entradas"]:
        row = db.get(Record, (user_id, e["kind"], e["id"]))
        current[(e["kind"], e["id"])] = row.data if row is not None else None

    remover, restaurar, manter, ja = [], [], [], []
    writes: dict[tuple[str, str], str] = {}
    deletes: set[tuple[str, str]] = set()
    for e in journal["entradas"]:
        kind, rid, key = e["kind"], e["id"], (e["kind"], e["id"])
        if kind in APPEND_ONLY:
            continue
        before, after, cur = _load(e["antes"]), _load(e["depois"]), _load(current[key])
        if cur is None:
            if before is not None:
                ja.append({"kind": kind, "id": rid, "label": _label(kind, before), "motivo": "excluído depois da importação; continua excluído"})
            continue
        if before is None:
            deletes.add(key)
            remover.append({"kind": kind, "id": rid, "label": _label(kind, cur), "editado": cur != after})
            continue
        reverted, kept = _revert(before, after, cur)
        if reverted == cur:
            continue
        try:
            data = e["antes"] if reverted == before else _validate(kind, rid, reverted)
        except StoreError:
            manter.append({"kind": kind, "id": rid, "label": _label(kind, cur), "motivo": "foi alterado depois da importação de um jeito que não dá para desfazer só em parte"})
            continue
        writes[key] = data
        restaurar.append({"kind": kind, "id": rid, "label": _label(kind, before), "campos_mantidos": kept})

    # Não apaga o que outros registros ainda usam (ex.: lançamento manual numa conta criada pela importação).
    final_text: dict[tuple[str, str], str] = {}
    for kind, rid, data in db.execute(select(Record.kind, Record.id, Record.data).where(Record.user_id == user_id)):
        if kind in (JOURNAL_KIND, *APPEND_ONLY):
            continue
        final_text[(kind, rid)] = writes.get((kind, rid), data)
    changed = True
    while changed:
        changed = False
        for key in sorted(deletes):
            token = json.dumps(key[1])
            user = next((k for k, txt in final_text.items() if k not in deletes and k != key and token in txt), None)
            if user is not None:
                deletes.discard(key)
                changed = True
                item = next(x for x in remover if (x["kind"], x["id"]) == key)
                remover.remove(item)
                manter.append({**item, "motivo": f"usado por {KIND_LABEL.get(user[0], (user[0],))[0]} {_label(user[0], _load(final_text[user]))}"})

    def resumo(items: list[dict]) -> list[dict]:
        out: dict[str, int] = {}
        for x in items:
            out[x["kind"]] = out.get(x["kind"], 0) + 1
        return [{"kind": k, "n": n, "nome": KIND_LABEL.get(k, (k, k))[0 if n == 1 else 1]} for k, n in out.items()]

    return {
        "id": import_id,
        "arquivo": journal.get("arq", ""),
        "data": journal.get("d", ""),
        "remover": remover,
        "restaurar": restaurar,
        "manter": manter,
        "ja_excluidos": ja,
        "resumo": {"remover": resumo(remover), "restaurar": resumo(restaurar), "manter": resumo(manter)},
        "editados_depois": sum(1 for x in remover if x["editado"]) + sum(1 for x in restaurar if x["campos_mantidos"]),
        "_writes": writes,
        "_deletes": deletes,
    }


def apply(db: Session, user_id: str, import_id: str, today: str, hora: str) -> dict:
    """Desfaz a importação numa única transação e registra no histórico de atividades."""
    p = plan(db, user_id, import_id)
    for (kind, rid), data in p["_writes"].items():
        row = db.get(Record, (user_id, kind, rid))
        if row is not None and row.data != data:
            row.data = data
            row.updated_at = utc_now()
    for kind, rid in p["_deletes"]:
        row = db.get(Record, (user_id, kind, rid))
        if row is not None:
            db.delete(row)
    db.delete(db.get(Record, (user_id, JOURNAL_KIND, import_id)))

    n_tx = sum(1 for x in p["remover"] if x["kind"] == "transactions")
    n_rest = len(p["restaurar"])
    outros = [f"{r['n']} {r['nome']}" for r in p["resumo"]["remover"] if r["kind"] not in ("transactions", "imports", "docs")]
    pl = lambda n, um, varios: f"{n} {um if n == 1 else varios}"
    texto = f"{p['arquivo']}: {pl(n_tx, 'lançamento removido', 'lançamentos removidos')}"
    if n_rest:
        texto += f", {pl(n_rest, 'registro restaurado', 'registros restaurados')}"
    if outros:
        texto += " · também removidos: " + ", ".join(outros)
    if p["manter"]:
        texto += f" · {pl(len(p['manter']), 'mantido por estar em uso', 'mantidos por estarem em uso')}"
    audit = {"id": "au-" + _h("desfazer", import_id, today, hora)[:10], "d": today, "h": hora, "a": "Importação desfeita", "r": texto[:2000], "u": "Você"}
    rid, data = validate_list_item("audit", audit)
    db.add(Record(user_id=user_id, kind="audit", id=rid, data=data, seq=_max_seq(db, user_id) + 1))
    db.commit()
    return {
        "removidos": len(p["remover"]),
        "restaurados": n_rest,
        "mantidos": len(p["manter"]),
        "lancamentos_removidos": n_tx,
        "resumo": p["resumo"],
    }


def public(p: dict) -> dict:
    return {k: v for k, v in p.items() if not k.startswith("_")}
