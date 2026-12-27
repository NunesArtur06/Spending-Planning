"""
Recorrências duplicadas em Contas a pagar.

Duas séries são a mesma conta recorrente quando têm o mesmo estabelecimento, valor parecido, a mesma
frequência e saem da mesma conta (ou do mesmo cartão). A importação usa estas regras para não sugerir
uma série que já existe; a tela de Recorrências usa para encontrar as duplicadas que já existem e
oferecer juntá-las.

Juntar mantém uma série e apaga as outras, sem perder nada:
- os pagamentos ligados à mão (coleção `links`, chave `série@vencimento`) passam para a ocorrência
  da série mantida no mesmo período;
- as alterações de ocorrências (`overrides`: valor, vencimento, observação, anexos, cancelamento)
  também passam, sem sobrescrever o que a série mantida já tinha;
- o texto que identificava os lançamentos das séries apagadas entra em `alias` da série mantida,
  para que os pagamentos reconhecidos automaticamente continuem ligados a ela.
"""

import calendar
import re
from datetime import date, timedelta
from typing import Any

from app.services.importer import STOP, _nn, merchant_key

# Tolerância de valor: contas de casa (luz, água, gás) variam mais de um mês para outro.
VALUE_TOLERANCE = 0.15
VALUE_TOLERANCE_HOME = 0.35
VALUE_TOLERANCE_MIN = 1.0


class MergeError(ValueError):
    """Pedido de junção inválido. A mensagem é mostrada ao usuário."""


# ---------------------------------------------------------------------------
# Regras de semelhança
# ---------------------------------------------------------------------------


def series_keys(s: dict) -> list[str]:
    """Textos que identificam os lançamentos da série: o `match`, os apelidos e, sem eles, o nome."""
    texts = [s.get("match") or s.get("nome") or "", *(s.get("alias") or [])]
    out: list[str] = []
    for t in texts:
        k = merchant_key(t) or _nn(t)
        if k and k not in out:
            out.append(k)
    return out


# Palavras que abrem a descrição de muitos lançamentos diferentes: sozinhas, não identificam o estabelecimento.
GENERIC_WORDS = {
    "pix", "ted", "doc", "pagamento", "pagto", "pgto", "pag", "compra", "compras", "transferencia", "transf", "boleto",
    "debito", "credito", "enviado", "enviada", "recebido", "recebida", "pelo", "para", "no", "na", "com", "tarifa", "saque", "deposito", "conta", "fatura",
    "parcela", "estorno", "loja", "lojas", "supermercado", "mercado", "posto", "farmacia", "restaurante", "padaria",
}


def _merchant_words(text: str) -> list[str]:
    """Palavras que identificam o estabelecimento: sem números, sem conectivos, sem o começo genérico
    ("Compra no débito", "Pagamento de boleto") e sem prefixo de intermediador ("DL*", "MP*", "PG *")."""
    words = [w for w in _nn(text).split() if w not in STOP and len(w) > 1 and not re.fullmatch(r"[a-z]?\d+[a-z]?", w)]
    if all(w in GENERIC_WORDS for w in words):
        return words[:4]
    while len(words) > 1 and (words[0] in GENERIC_WORDS or len(words[0]) <= 2):
        words = words[1:]
    return words[:4]


def same_merchant(a: str, b: str) -> bool:
    """Mesmo estabelecimento, mesmo escrito de outro jeito no extrato ("Google YouTube Premium",
    "GOOGLE *YouTubePremium", "DL*GOOGLE YOUTUBE"): chaves iguais, uma começa pela outra, a mesma marca
    no início ou a maior parte das palavras em comum."""
    wa, wb = _merchant_words(a), _merchant_words(b)
    if not wa or not wb:
        return False
    if all(w in GENERIC_WORDS for w in wa) or all(w in GENERIC_WORDS for w in wb):
        return wa == wb
    short, long_ = sorted((wa, wb), key=len)
    if long_[: len(short)] == short:
        return True
    ja, jb = "".join(wa), "".join(wb)
    if min(len(ja), len(jb)) >= 5 and (ja.startswith(jb) or jb.startswith(ja)):
        return True
    if wa[0] == wb[0] and len(wa[0]) >= 4 and wa[0] not in GENERIC_WORDS:
        return True
    A, B = ({w for w in ws if len(w) > 2 and w not in GENERIC_WORDS} for ws in (wa, wb))
    return bool(A and B) and len(A & B) / min(len(A), len(B)) >= 2 / 3


def similar_value(a: float, b: float, cat: str | None = None) -> bool:
    a, b = abs(float(a or 0)), abs(float(b or 0))
    tol = VALUE_TOLERANCE_HOME if cat == "casa" else VALUE_TOLERANCE
    return abs(a - b) <= max(tol * max(a, b), VALUE_TOLERANCE_MIN)


def same_source(a: dict, b: dict) -> bool:
    """Mesmo cartão, ou mesma conta quando nenhuma das duas é de cartão."""
    if a.get("cartao") or b.get("cartao"):
        return bool(a.get("cartao")) and a.get("cartao") == b.get("cartao")
    return (a.get("conta") or "") == (b.get("conta") or "")


def series_match(s: dict, merchant: str, valor: float, cat: str | None = None) -> bool:
    """A série `s` cobre um gasto deste estabelecimento e deste valor? (a origem é conferida à parte)"""
    return any(same_merchant(k, merchant) for k in series_keys(s)) and similar_value(s.get("valor") or 0, valor, cat or s.get("cat"))


def are_duplicates(a: dict, b: dict) -> bool:
    if a.get("id") == b.get("id") or "encerrada" in (a.get("st"), b.get("st")):
        return False
    if (a.get("freq") or "mensal") != (b.get("freq") or "mensal") or (a.get("m") or "BRL") != (b.get("m") or "BRL"):
        return False
    if not same_source(a, b):
        return False
    cat = "casa" if "casa" in (a.get("cat"), b.get("cat")) else a.get("cat")
    keys_a, keys_b = series_keys(a), series_keys(b)
    return any(same_merchant(x, y) for x in keys_a for y in keys_b) and similar_value(a.get("valor") or 0, b.get("valor") or 0, cat)


# ---------------------------------------------------------------------------
# Detecção
# ---------------------------------------------------------------------------


def _links_of(links: dict, sid: str) -> int:
    return sum(len(v or []) for k, v in links.items() if k.split("@", 1)[0] == sid)


def find_duplicates(state: dict) -> list[dict]:
    """Grupos de séries duplicadas. Cada grupo traz a série sugerida para ficar (`manter`) e as outras."""
    cols = state.get("collections", {})
    series = [s for s in cols.get("series", []) if s.get("st") != "encerrada"]
    links = cols.get("links", {}) or {}
    parent = {s["id"]: s["id"] for s in series}

    def root(x: str) -> str:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    for i, a in enumerate(series):
        for b in series[i + 1:]:
            if are_duplicates(a, b):
                parent[root(b["id"])] = root(a["id"])

    groups: dict[str, list[dict]] = {}
    for s in series:
        groups.setdefault(root(s["id"]), []).append(s)

    out = []
    for members in groups.values():
        if len(members) < 2:
            continue
        # Fica a série com mais pagamentos ligados; no empate, a mais antiga; depois a ativa
        ranked = sorted(members, key=lambda s: (-_links_of(links, s["id"]), s.get("inicio") or "", s.get("st") != "ativa"))
        out.append({
            "manter": ranked[0]["id"],
            "series": [{"id": s["id"], "nome": s.get("nome"), "valor": s.get("valor"), "m": s.get("m", "BRL"), "freq": s.get("freq"),
                        "dia": s.get("dia"), "conta": s.get("conta"), "cartao": s.get("cartao"), "inicio": s.get("inicio"),
                        "st": s.get("st"), "pagamentos": _links_of(links, s["id"])} for s in ranked],
        })
    return sorted(out, key=lambda g: g["series"][0]["nome"] or "")


# ---------------------------------------------------------------------------
# Junção
# ---------------------------------------------------------------------------


def _clamp(y: int, m: int, d: int) -> date:
    return date(y, m, min(max(1, d), calendar.monthrange(y, m)[1]))


def occurrence_for(keep: dict, venc: str) -> str:
    """Vencimento da série mantida no mesmo período do vencimento `venc` de outra série."""
    d = date.fromisoformat(venc)
    if keep.get("freq") == "semanal":
        start = date.fromisoformat(keep["inicio"])
        n = round((d - start).days / 7)
        return (start + timedelta(days=7 * n)).isoformat()
    return _clamp(d.year, d.month, int(keep.get("dia") or d.day)).isoformat()


def _merge_override(target: dict, extra: dict) -> dict:
    """O que a série mantida já tinha vence; anexos e observações se somam. Campos vazios (None) não contam."""
    target = {k: v for k, v in target.items() if v is not None}
    extra = {k: v for k, v in extra.items() if v is not None}
    out = {**extra, **target}
    anexos = [*(target.get("anexos") or []), *(extra.get("anexos") or [])]
    if anexos:
        out["anexos"] = anexos
    obs = [o for o in (target.get("obs"), extra.get("obs")) if o]
    if obs:
        out["obs"] = " · ".join(dict.fromkeys(obs))
    return out


def merge(state: dict, keep_id: str, drop_ids: list[str]) -> tuple[dict, dict]:
    """Junta as séries `drop_ids` em `keep_id`. Devolve (changes para store.apply_changes, resumo)."""
    cols = state.get("collections", {})
    by_id = {s["id"]: s for s in cols.get("series", [])}
    keep = by_id.get(keep_id)
    if keep is None:
        raise MergeError("A recorrência escolhida para ficar não existe mais.")
    drop_ids = list(dict.fromkeys(i for i in drop_ids if i != keep_id))
    if not drop_ids:
        raise MergeError("Escolha ao menos uma recorrência para juntar.")
    drops = []
    for sid in drop_ids:
        s = by_id.get(sid)
        if s is None:
            raise MergeError("Uma das recorrências não existe mais. Atualize a página e tente de novo.")
        if not same_source(keep, s):
            raise MergeError(f"\"{s.get('nome')}\" é de outra conta ou cartão e não pode ser juntada a \"{keep.get('nome')}\".")
        drops.append(s)

    links: dict[str, list] = {k: list(v or []) for k, v in (cols.get("links") or {}).items()}
    ovr: dict[str, dict] = {k: dict(v or {}) for k, v in (cols.get("overrides") or {}).items()}
    link_up: dict[str, list] = {}
    ovr_up: dict[str, dict] = {}
    link_del: list[str] = []
    ovr_del: list[str] = []
    moved = 0

    new_keep = dict(keep)
    alias = list(new_keep.get("alias") or [])
    own = {_nn(new_keep.get("match") or new_keep.get("nome") or "")}
    for s in drops:
        for text in [s.get("match") or s.get("nome") or "", *(s.get("alias") or [])]:
            if text and _nn(text) not in own and text not in alias:
                alias.append(text)
        if s.get("inicio") and s["inicio"] < (new_keep.get("inicio") or s["inicio"]):
            new_keep["inicio"] = s["inicio"]
        new_keep["juntadas"] = [*(new_keep.get("juntadas") or []), {"id": s["id"], "nome": s.get("nome")}]

        prefix = s["id"] + "@"
        for key in sorted(k for k in links if k.startswith(prefix)):
            items = links.pop(key)
            target = keep_id + "@" + occurrence_for(keep, key[len(prefix):])
            cur = link_up.get(target, links.get(target, []))
            seen = {(p.get("tx"), p.get("d"), p.get("v")) for p in cur}
            add = [p for p in items if (p.get("tx"), p.get("d"), p.get("v")) not in seen]
            moved += len(add)
            link_up[target] = [*cur, *add]
            links[target] = link_up[target]
            link_del.append(key)
        for key in sorted(k for k in ovr if k.startswith(prefix)):
            extra = ovr.pop(key)
            target = keep_id + "@" + occurrence_for(keep, key[len(prefix):])
            # O vencimento alterado na série apagada não vale para a ocorrência da outra série
            extra.pop("venc", None)
            merged = _merge_override(ovr_up.get(target, ovr.get(target, {})), extra)
            ovr_up[target] = merged
            ovr[target] = merged
            ovr_del.append(key)
    if alias:
        new_keep["alias"] = alias

    changes: dict[str, Any] = {
        "upserts": {"series": [new_keep]},
        "deletes": {"series": [s["id"] for s in drops]},
    }
    if link_up:
        changes["upserts"]["links"] = [{"id": k, "value": v} for k, v in link_up.items()]
    if ovr_up:
        changes["upserts"]["overrides"] = [{"id": k, "value": v} for k, v in ovr_up.items()]
    if link_del:
        changes["deletes"]["links"] = [k for k in link_del if k not in link_up]
    if ovr_del:
        changes["deletes"]["overrides"] = [k for k in ovr_del if k not in ovr_up]
    resumo = {"manter": keep_id, "nome": keep.get("nome"), "juntadas": [s["id"] for s in drops], "pagamentos": moved}
    return changes, resumo

