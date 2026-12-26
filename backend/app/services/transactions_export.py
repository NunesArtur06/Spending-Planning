"""
Exportação da tela Transações: os mesmos filtros e a mesma ordem da lista do site (web/views1.js, txFiltered),
para o arquivo ter exatamente as linhas e o total que a pessoa está vendo.
"""

import calendar
import unicodedata
import re
from typing import Any

from app.services.sheets import Col

# Mesmas tabelas do site (web/core.js e web/data.js)
FX = {"BRL": 1.0, "USD": 5.42, "EUR": 5.87}
TIPOS = {"receita": "Receita", "despesa": "Despesa", "transferencia": "Transferência", "aporte": "Aporte", "resgate": "Resgate",
         "compra_ativo": "Compra de ativo", "venda_ativo": "Venda de ativo", "pagamento_fatura": "Pagamento de fatura",
         "ajuste": "Ajuste", "estorno": "Estorno"}
ACTIVE = ("confirmado", "conciliado")
MOV_FORA = ("aporte", "resgate", "compra_ativo", "venda_ativo", "ajuste")
FILTROS = ("q", "de", "ate", "conta", "cartao", "cat", "tipo", "mov", "st", "og", "tag", "tagm")

COLUNAS = [Col("Data", "data"), Col("Descrição"), Col("Valor", "numero"), Col("Moeda"), Col("Tipo"), Col("Categoria"),
           Col("Subcategoria"), Col("Conta ou cartão"), Col("Status"), Col("Parcela"), Col("Observações")]


def norm(s: Any) -> str:
    """Igual ao norm() do site: sem acentos, minúsculas, só letras, números e espaços."""
    t = unicodedata.normalize("NFD", str(s or ""))
    t = "".join(ch for ch in t if not ("\u0300" <= ch <= "\u036f")).lower()
    t = re.sub(r"[^a-z0-9 ]", " ", t)
    return re.sub(r"\s+", " ", t).strip()


def value_query(q: Any) -> tuple[int, int, int] | None:
    """
    Busca por valor, igual ao valorBusca() do site: "45,90", "45.90", "R$ 45,90" e "1.234,56" acham o valor exato;
    número inteiro acha todos os centavos dele ("45" vai de 45,00 a 45,99). Devolve (mínimo, máximo) em centavos e o
    sinal pedido: 0 quando a pessoa não digitou sinal (acha entradas e saídas).
    """
    m = re.fullmatch(r"([+\-−]?)\s*(?:r\$)?\s*([+\-−]?)\s*([0-9.,]+)", str(q or "").strip(), re.IGNORECASE)
    if not m:
        return None
    s = m.group(3)
    sinal = {"": 0, "+": 1}.get(m.group(1) or m.group(2), -1)
    if re.fullmatch(r"[0-9]+|[0-9]{1,3}(?:\.[0-9]{3})+", s):
        n = int(s.replace(".", "")) * 100
        return n, n + 99, sinal
    d = re.fullmatch(r"([0-9]+|[0-9]{1,3}(?:\.[0-9]{3})+),([0-9]{1,2})", s) or re.fullmatch(r"([0-9]+)\.([0-9]{1,2})", s)
    if not d:
        return None
    n = int(d.group(1).replace(".", "")) * 100 + int(d.group(2).ljust(2, "0"))
    return n, n, sinal


def value_matches(v: Any, faixa: tuple[int, int, int] | None) -> bool:
    if faixa is None:
        return False
    v = float(v or 0)
    lo, hi, sinal = faixa
    return lo <= int(abs(v) * 100 + 0.5) <= hi and (not sinal or v * sinal > 0)


def _digs(c: dict | None) -> str:
    return f" ••{c['fim']}" if c and c.get("fim") and c["fim"] != "0000" else ""


def source_name(t: dict, accounts: dict, cards: dict) -> str:
    c = cards.get(t.get("cartao")) if t.get("cartao") else None
    a = accounts.get(t.get("conta")) if t.get("conta") else None
    if c and c.get("mod") == "credito":
        return f"{c.get('nome', '')}{_digs(c)}"
    if c:
        return f"{a.get('nome', '') if a else ''} (débito{_digs(c)})"
    return a.get("nome", "—") if a else "—"


def filter_transactions(state: dict, filtros: dict | None, ordem: dict | None = None) -> list[dict]:
    cols = state.get("collections", {})
    base = (state.get("settings") or {}).get("base") or "BRL"
    cats = {c["id"]: c for c in cols.get("categories", [])}
    u = {k: str((filtros or {}).get(k) or "") for k in FILTROS}
    q, valor = norm(u["q"]), value_query(u["q"])
    tags = {x for x in u["tag"].split("\n") if x}

    def cat_name(t: dict) -> str:
        return (cats.get(t.get("cat")) or {}).get("nome", "—")

    def ok(t: dict) -> bool:
        if q and q not in norm(f"{t.get('desc', '')} {t.get('obs') or ''} {cat_name(t)} {t.get('ext') or ''}") and not value_matches(t.get("v"), valor):
            return False
        if tags:
            tem = tags & set(t.get("tags") or [])
            if not tem or (u["tagm"] == "todas" and tem != tags):
                return False
        if u["de"] and t["d"] < u["de"]:
            return False
        if u["ate"] and t["d"] > u["ate"]:
            return False
        for k in ("conta", "cartao", "cat", "tipo", "st", "og"):
            if u[k] and (t.get(k) or "") != u[k]:
                return False
        if u["mov"]:
            v = t.get("v") or 0
            if not (t.get("st") in ACTIVE and t.get("conta") and t.get("tipo") not in MOV_FORA and (v > 0 if u["mov"] == "ent" else v < 0)):
                return False
        return True

    rows = [t for t in cols.get("transactions", []) if ok(t)]
    sort = (ordem or {}).get("sort") or "d"
    direction = -1 if int((ordem or {}).get("dir") or -1) < 0 else 1
    keys = {
        "d": lambda t: t["d"] + str(t["id"]).rjust(8, "0"),
        "desc": lambda t: norm(t.get("desc")),
        "v": lambda t: (t.get("v") or 0) * FX.get(t.get("m") or "BRL", 1) / FX.get(base, 1),
        "cat": cat_name,
    }
    return sorted(rows, key=keys.get(sort, keys["d"]), reverse=direction < 0)


def rows_for(state: dict, txs: list[dict]) -> list[list[Any]]:
    cols = state.get("collections", {})
    cats = {c["id"]: c for c in cols.get("categories", [])}
    accounts = {a["id"]: a for a in cols.get("accounts", [])}
    cards = {c["id"]: c for c in cols.get("cards", [])}
    return [[t["d"], t.get("desc", ""), round(float(t.get("v") or 0), 2), t.get("m") or "BRL", TIPOS.get(t.get("tipo"), t.get("tipo") or ""),
             (cats.get(t.get("cat")) or {}).get("nome", "—"), t.get("sub") or "", source_name(t, accounts, cards), t.get("st") or "",
             t.get("parc") or "", t.get("obs") or ""] for t in txs]


def file_name(filtros: dict | None, txs: list[dict], formato: str) -> str:
    de, ate = (filtros or {}).get("de") or "", (filtros or {}).get("ate") or ""
    if de and ate and de[:7] == ate[:7] and de[8:] == "01" and int(ate[8:]) == calendar.monthrange(int(ate[:4]), int(ate[5:7]))[1]:
        per = de[:7]
    elif de[4:] == "-01-01" and ate == f"{de[:4]}-12-31":
        per = de[:4]
    elif de or ate:
        per = f"{de or 'inicio'}_a_{ate or 'hoje'}"
    else:
        ds = sorted(t["d"] for t in txs)
        a, b = (ds[0][:7], ds[-1][:7]) if ds else ("", "")
        per = a if a == b else f"{a}_a_{b}"
    return f"transacoes_{per}.{formato}"
