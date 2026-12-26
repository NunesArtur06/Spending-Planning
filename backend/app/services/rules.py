"""
Regras de categoria criadas pelo usuário.

Uma regra tem uma condição (texto da descrição, valor, conta ou cartão, entrada ou saída) e ações (categoria e
subcategoria, nome padrão, tag, ignorar). Vale a primeira regra ativa que bater, pela ordem definida na tela.
O mesmo teste é usado na importação, em "Testar regra" e em "Aplicar aos lançamentos que já existem".
"""

from datetime import date
from typing import Any

from app.services.transactions_export import norm

# Só lançamentos de receita e despesa recebem categoria de regra: transferências entre contas suas,
# pagamentos de fatura e aplicações mantêm a classificação do sistema.
CAT_TYPES = ("receita", "despesa", "estorno")
FIELDS = ("cat", "sub", "desc", "tags", "st", "catManual")


def label(rule: dict) -> str:
    return (rule.get("nome") or "").strip() or f"“{rule.get('texto', '').strip()}”"


def ordered(rules: list[dict]) -> list[dict]:
    """Regras ativas na ordem em que valem."""
    return [r for _, r in sorted(((float(r.get("ordem") or 0), i), r) for i, r in enumerate(rules) if r.get("ativo", True))]


def matches(rule: dict, *, desc: str, banco: str = "", v: float, conta: str | None = None, cartao: str | None = None) -> bool:
    alvo = norm(rule.get("texto"))
    if not alvo:
        return False
    op = rule.get("op") or "contem"
    textos = [x for x in (norm(desc), norm(banco)) if x]
    hit = any(alvo in t if op == "contem" else t.startswith(alvo) if op == "comeca" else t == alvo for t in textos)
    if not hit:
        return False
    sentido = rule.get("sentido") or "ambos"
    if (sentido == "entrada" and v <= 0) or (sentido == "saida" and v >= 0):
        return False
    a = abs(v or 0)
    modo = rule.get("valor_modo") or ""
    if modo == "exato" and abs(a - float(rule.get("valor") or 0)) >= 0.005:
        return False
    if modo == "faixa" and not (float(rule.get("valor_min") or 0) - 0.005 <= a <= float(rule.get("valor_max") or 0) + 0.005):
        return False
    if rule.get("conta") and (conta or "") != rule["conta"]:
        return False
    if rule.get("cartao") and (cartao or "") != rule["cartao"]:
        return False
    return True


def first_match(rules: list[dict], **kw: Any) -> dict | None:
    return next((r for r in ordered(rules) if matches(r, **kw)), None)


def actions_text(rule: dict, cats: dict[str, dict]) -> str:
    if rule.get("ignorar"):
        return "ignorar"
    parts = []
    if rule.get("cat"):
        nome = (cats.get(rule["cat"]) or {}).get("nome", rule["cat"])
        parts.append(nome + (f" › {rule['sub']}" if rule.get("sub") else ""))
    if (rule.get("nome_padrao") or "").strip():
        parts.append(f"nome “{rule['nome_padrao'].strip()}”")
    if (rule.get("tag") or "").strip():
        parts.append(f"tag {rule['tag'].strip()}")
    if rule.get("graf") is False:
        parts.append("fora dos gráficos")
    return ", ".join(parts)


# ----- lançamentos que já existem -----
def is_manual(t: dict) -> bool:
    """Categoria escolhida à mão: marcada pelo site ou registrada no histórico do lançamento."""
    if t.get("catManual"):
        return True
    for h in t.get("hist") or []:
        a = str(h.get("a") or "")
        if a.startswith("Categoria:") or a.startswith("Reclassificad") or (a.startswith("Editado:") and "cat" in a.split(":", 1)[1].replace(" ", "").split(",")):
            return True
    return False


def outcome(rule: dict, t: dict, cats: dict[str, dict]) -> dict:
    """Campos do lançamento depois da regra."""
    out = {k: t.get(k) for k in FIELDS}
    if rule.get("ignorar"):
        out["st"] = "cancelado"
        return out
    if (rule.get("nome_padrao") or "").strip():
        out["desc"] = rule["nome_padrao"].strip()
    if rule.get("cat") and rule["cat"] in cats and t.get("tipo") in CAT_TYPES:
        out["cat"], out["sub"] = rule["cat"], rule.get("sub") or ""
    tag = (rule.get("tag") or "").strip()
    if tag and tag not in (t.get("tags") or []):
        out["tags"] = [*(t.get("tags") or []), tag]
    return out


def plan(state: dict, rule: dict, incluir_manuais: bool = True) -> dict:
    """O que a regra pegaria entre os lançamentos existentes e o que mudaria em cada um, sem alterar nada."""
    cols = state.get("collections", {})
    cats = {c["id"]: c for c in cols.get("categories", [])}
    itens, pegaria, manuais = [], 0, 0
    for t in cols.get("transactions", []):
        if t.get("st") == "cancelado":
            continue
        if not matches(rule, desc=t.get("desc", ""), banco=t.get("banco", ""), v=float(t.get("v") or 0), conta=t.get("conta"), cartao=t.get("cartao")):
            continue
        pegaria += 1
        depois = outcome(rule, t, cats)
        antes = {k: t.get(k) for k in FIELDS}
        manual = is_manual(t) and depois["cat"] != antes["cat"]
        manuais += manual
        muda = depois != antes and (incluir_manuais or not manual)
        itens.append({"id": t["id"], "d": t["d"], "desc": t.get("desc", ""), "v": t.get("v"), "m": t.get("m") or "BRL",
                      "antes": antes, "depois": depois, "manual": manual, "muda": muda})
    itens.sort(key=lambda x: x["d"], reverse=True)
    return {"pegaria": pegaria, "mudam": sum(1 for x in itens if x["muda"]), "manuais": manuais, "itens": itens}


def _change_text(antes: dict, depois: dict, cats: dict[str, dict]) -> str:
    nome = lambda c, s: (cats.get(c) or {}).get("nome", c or "—") + (f" › {s}" if s else "")  # noqa: E731
    parts = []
    if depois["st"] != antes["st"]:
        parts.append("cancelado")
    if depois["cat"] != antes["cat"] or depois["sub"] != antes["sub"]:
        parts.append(f"categoria {nome(antes['cat'], antes['sub'])} → {nome(depois['cat'], depois['sub'])}")
    if depois["desc"] != antes["desc"]:
        parts.append(f"nome “{antes['desc']}” → “{depois['desc']}”")
    if depois["tags"] != antes["tags"]:
        parts.append("tag " + ", ".join(sorted(set(depois["tags"] or []) - set(antes["tags"] or []))))
    return "; ".join(parts)


def _set(t: dict, fields: dict) -> dict:
    out = dict(t)
    for k, v in fields.items():
        if v is None:
            out.pop(k, None)
        else:
            out[k] = v
    return out


def apply(state: dict, rule: dict, incluir_manuais: bool, ids: list[str] | None, today: date, hora: str) -> tuple[dict, dict]:
    """Aplica a regra aos lançamentos existentes. Guarda o estado anterior para desfazer."""
    cols = state.get("collections", {})
    cats = {c["id"]: c for c in cols.get("categories", [])}
    txs = {t["id"]: t for t in cols.get("transactions", [])}
    p = plan(state, rule, incluir_manuais)
    escolhidos = [x for x in p["itens"] if x["muda"] and (ids is None or x["id"] in ids)]
    up, undo = [], []
    for x in escolhidos:
        t = txs[x["id"]]
        depois = dict(x["depois"])
        hist = [*(t.get("hist") or []), {"d": today.isoformat(), "h": hora, "a": f"Regra {label(rule)}: {_change_text(x['antes'], depois, cats)}", "u": "Você"}]
        up.append({**_set(t, depois), "hist": hist, "regra": rule["id"]})
        undo.append({"id": t["id"], "antes": x["antes"], "regra": t.get("regra")})
    n = len(up)
    resumo = {"alterados": n, "manuais_ignorados": 0 if incluir_manuais else p["manuais"]}
    if not n:
        return {"upserts": {}, "deletes": {}}, resumo
    new_rule = {**rule, "usos": int(rule.get("usos") or 0) + n,
                "ultima": {"d": today.isoformat(), "h": hora, "n": n, "itens": undo}}
    audit = {"id": f"au-regra-{rule['id']}-{today.isoformat()}-{hora.replace(':', '')}-{new_rule['usos']}"[:160], "d": today.isoformat(), "h": hora,
             "a": "Regra aplicada", "r": f"{label(rule)} → {actions_text(rule, cats)}: {n} lançamentos alterados", "u": "Você"}
    return {"upserts": {"transactions": up, "rules": [new_rule], "audit": [audit]}, "deletes": {}}, resumo


def undo(state: dict, rule: dict, today: date, hora: str) -> tuple[dict, dict]:
    """Volta os lançamentos da última aplicação da regra ao que eram antes."""
    last = rule.get("ultima") or {}
    txs = {t["id"]: t for t in state.get("collections", {}).get("transactions", [])}
    up = []
    for it in last.get("itens") or []:
        t = txs.get(it["id"])
        if not t:
            continue
        hist = [*(t.get("hist") or []), {"d": today.isoformat(), "h": hora, "a": f"Desfeita a regra {label(rule)}", "u": "Você"}]
        up.append({**_set(t, {**it["antes"], "regra": it.get("regra")}), "hist": hist})
    new_rule = {k: v for k, v in rule.items() if k != "ultima"}
    new_rule["usos"] = max(0, int(rule.get("usos") or 0) - int(last.get("n") or 0))
    audit = {"id": f"au-desfaz-{rule['id']}-{today.isoformat()}-{hora.replace(':', '')}"[:160], "d": today.isoformat(), "h": hora,
             "a": "Regra desfeita", "r": f"{label(rule)}: {len(up)} lançamentos voltaram ao que eram", "u": "Você"}
    return {"upserts": {"transactions": up, "rules": [new_rule], "audit": [audit]}, "deletes": {}}, {"restaurados": len(up)}


# ----- importação -----
def apply_to_rows(rules: list[dict], rows: list[dict], cat_ids: set[str]) -> dict[str, int]:
    """Aplica as regras às linhas da prévia, depois da sugestão automática. Devolve quantas linhas cada regra pegou."""
    active = ordered(rules)
    if not active:
        return {}
    used: dict[str, int] = {}
    for r in rows:
        if r.get("erro") or not r.get("tipo"):
            continue
        rule = next((x for x in active if matches(x, desc=r.get("desc", ""), banco=r.get("banco", ""), v=r["v"], conta=r.get("conta"), cartao=r.get("cartao"))), None)
        if rule is None:
            continue
        info = {"id": rule["id"], "nome": label(rule)}
        if rule.get("sugerir"):
            r["sugestao"] = {**info, "acoes": rule_actions_preview(rule, r, cat_ids)}
            continue
        r["regra"] = info
        r["extra"]["regra"] = rule["id"]
        used[rule["id"]] = used.get(rule["id"], 0) + 1
        if rule.get("ignorar"):
            r["pular"] = f"Ignorado pela regra {label(rule)}"
            continue
        if (rule.get("nome_padrao") or "").strip():
            r["desc"] = rule["nome_padrao"].strip()
        if rule.get("cat") in cat_ids and r.get("tipo") in CAT_TYPES:
            r["cat"], r["sub"] = rule["cat"], rule.get("sub") or ""
            # a nota da categoria automática não vale mais
            r["notas"] = [n for n in r["notas"] if n != "Categoria aprendida de lançamentos anteriores"]
        tag = (rule.get("tag") or "").strip()
        if tag:
            r["extra"]["tags"] = sorted({*(r["extra"].get("tags") or []), tag})
            if tag not in r["tags"]:
                r["tags"].append(tag)
        r["notas"].append(f"Pela regra {label(rule)}")
    return used


def rule_actions_preview(rule: dict, r: dict, cat_ids: set[str]) -> dict:
    out: dict[str, Any] = {}
    if rule.get("ignorar"):
        out["ignorar"] = True
        return out
    if (rule.get("nome_padrao") or "").strip():
        out["desc"] = rule["nome_padrao"].strip()
    if rule.get("cat") in cat_ids and r.get("tipo") in CAT_TYPES:
        out["cat"], out["sub"] = rule["cat"], rule.get("sub") or ""
    if (rule.get("tag") or "").strip():
        out["tag"] = rule["tag"].strip()
    return out
