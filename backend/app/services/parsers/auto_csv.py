"""
Leitor automático de CSV de extratos e faturas.

Não depende do banco. Acha o cabeçalho, descobre o papel de cada coluna pelo nome e pelo conteúdo
e devolve os lançamentos com o sinal certo (saída negativa). Quando não tem certeza, diz o porquê
(avisos) e o assistente só pede para conferir as colunas.

Variações tratadas (cada uma tem teste em tests/test_auto_csv.py):
- codificação UTF-8 (com ou sem BOM), Latin-1/Windows-1252 e UTF-16 ("CSV Unicode" do Excel);
- separador ; , tab ou |, a linha "sep=;" do Excel e vírgula decimal sem aspas num CSV separado por vírgula;
- linhas de título antes do cabeçalho (banco, agência e conta, titular, período, saldos), arquivo sem
  cabeçalho, cabeçalho repetido no meio, seções no fim ("Lançamentos futuros") e notas de rodapé;
- datas dd/mm/aaaa, dd/mm/aa, dd-mm-aaaa, dd.mm.aaaa, aaaa-mm-dd, aaaammdd, com hora, com mês por
  extenso (15 jan 2026, 15/JAN/2026, 15 de janeiro de 2026) e sem ano (15/01: o ano vem do período);
  mês antes do dia (mm/dd) só quando o próprio arquivo prova, com um "dia" acima de 12 na 2ª posição;
- valores 1.234,56 | 1,234.56 | 1234.56 | R$ 1.234,56 | -R$ 50,00 | 50,00- | (50,00) | 50,00 D | --16.00;
  o formato (vírgula ou ponto decimal) é decidido pela coluna inteira, não célula a célula;
- sinal: valor com sinal, colunas separadas de crédito e débito, coluna de tipo (D/C, Débito/Crédito,
  Entrada/Saída), fatura com compras positivas; conferido pela coluna de saldo quando ela existe;
- coluna de saldo (nunca usada como valor) e linhas de saldo e total (não viram lançamento, mas o saldo
  informado vira o saldo da conta);
- duas colunas de data (lançamento × contábil/balancete/vencimento): vale a do lançamento ou da compra;
- descrição em duas colunas (Lançamento + Detalhes, Histórico + Descrição, Título + Descrição) e
  descrição continuada na linha de baixo;
- identificador do banco só quando é único por linha (número de documento repetido não serve);
- parcela numa coluna ("2/6", "2 de 6", "Única") ou em duas (número e quantidade);
- categoria e subcategoria do banco, situação (cancelado é ignorado, pendente/agendado fica previsto);
- valor em moeda estrangeira e em reais: vale o em reais;
- arquivo com várias contas e cartões (agregadores e Open Finance): cada linha leva a sua origem.
"""

from __future__ import annotations

import csv
import io
import re
from collections import Counter
from dataclasses import dataclass, field
from datetime import date, timedelta

from app.services.parsers.base import StatementParseError, decode_bytes, normalize_text, parse_number
from app.services.parsers.origin import BANK_CODES, bank_from_text, bank_key

MONTHS = {"jan": 1, "fev": 2, "feb": 2, "mar": 3, "abr": 4, "apr": 4, "mai": 5, "may": 5, "jun": 6, "jul": 7,
          "ago": 8, "aug": 8, "set": 9, "sep": 9, "out": 10, "oct": 10, "nov": 11, "dez": 12, "dec": 12}
_TIME = r"(?:(?:\s+|t)\d{1,2}:\d{2}(?::\d{2})?(?:\.\d+)?\s*(?:[ap]m|z|[+\-]\d{2}:?\d{2})?)?"
RE_DMY = re.compile(r"^(\d{1,2})[/\-.](\d{1,2})[/\-.](\d{4}|\d{2})" + _TIME + "$")
RE_YMD = re.compile(r"^(\d{4})[/\-.](\d{1,2})[/\-.](\d{1,2})" + _TIME + "$")
RE_COMPACT = re.compile(r"^((?:19|20)\d{2})(\d{2})(\d{2})$")
RE_DM = re.compile(r"^(\d{1,2})[/\-.](\d{1,2})$")
RE_TXT = re.compile(r"^(\d{1,2})(?:\s+de)?[\s/\-.]+([a-z]{3,9})\.?(?:\s+de)?(?:[\s/\-.,]+(\d{4}|\d{2}))?" + _TIME + "$")
RE_TXT_US = re.compile(r"^([a-z]{3,9})\.?\s+(\d{1,2}),?\s+(\d{4})$")

DEBIT_WORDS = {"d", "deb", "debito", "debitos", "saida", "saidas", "despesa", "despesas", "-", "debit", "out", "dr", "s"}
CREDIT_WORDS = {"c", "cred", "credito", "creditos", "entrada", "entradas", "receita", "receitas", "+", "credit", "in", "cr", "e"}
CANCELLED = r"\b(cancelad[oa]s?|estornad[oa]|reverted|declined|recusad[oa]|negad[oa]|failed|falhou|devolvid[oa])\b"
PENDING = r"\b(pendente|agendad[oa]|programad[oa]|pending|scheduled|a compensar|futuro|futura)\b"
RE_SALDO_ROW = r"^(s a l d o|saldo|sdo|sld)\b"
RE_TOTAL_ROW = r"^(total|totais|subtotal|sub total|soma|valor total)\b"
RE_CARD_TXT = re.compile(r"^(mastercard|master|visa|elo|amex|american express|hipercard|hiper|diners|cartao(?: de credito| virtual)?|card|final)\b\D*(?P<fim>\d{4})$")
RE_PAY_CARD = r"\b(pagamento( \w+)? recebido|pagamento (de |da )?fatura|pagto (de |da )?fatura|pgto fatura|inclusao de pagamento|pagamento efetuado|credito de pagamento|pagamento on ?line|pagamento de cartao)\b"

# Papel de cada coluna pelo nome (texto normalizado). A ordem importa: o primeiro que casar vence.
ROLE_NAMES: list[tuple[str, str]] = [
    ("estrangeiro", r"us\$|\busd\b|dolar|moeda estrangeira|valor original|\bcotacao\b|\beur\b"),
    ("saldo", r"\bsaldos?\b|\bbalance\b"),
    ("tipo", r"^tipo( (de )?(lancamento|transacao|movimento|operacao))?$|\bd ?c\b|\bc ?d\b|deb ?cred|debito credito|credito debito|^natureza\b|entrada saida|^sinal$|^type$|^operacao$"),
    ("parc_n", r"\b(numero|n|no|num)( da)? parcela\b|^parcela atual$"),
    ("parc_t", r"\b(quantidade|qtd|qtde|total|numero|n|no)( de)? parcelas\b|^parcelas$|^plano$"),
    ("parcela", r"\bparcelas?\b|installments?"),
    ("cartao_fim", r"final (do )?cartao|cartao final|ultimos (4 )?digitos|^cartao$|^card$|numero do cartao"),
    ("cartao_nome", r"nome (no|do) cartao|\bportador\b|^titular( do cartao)?$|cardholder"),
    ("data", r"\b(data|date|dt|dia|fecha|quando)\b"),
    ("credito", r"\b(creditos?|entradas?|deposits?|recebidos?|receitas?|credit|money in|paid in)\b"),
    ("debito", r"\b(debitos?|saidas?|withdrawals?|pagos?|despesas?|debit|money out|paid out)\b"),
    ("valor", r"\b(valor|valores|amount|value|quantia|montante|vlr|vl|importe)\b|net amount|^total$"),
    ("ext", r"\b(identificador|id|fitid|nr ?doc|num ?doc|documento|docto|doc|reference id|referencia|transaction id|codigo|autenticacao|nsu|controle)\b"),
    ("subcat", r"\bsub ?categorias?\b|subcategory"),
    ("cat", r"^(categoria|categorias|category|grupo)\b"),
    ("status", r"\b(situacao|status|state|estado)\b"),
    ("origem", r"^(origem|tipo de conta|tipo da conta|produto|product|modalidade)$"),
    ("inst", r"\b(instituicao|banco|bank|instituicao financeira)\b"),
    ("ag", r"^(agencia|ag|ag origem|agencia origem)$"),
    ("conta", r"^(conta|numero da conta|n conta|no conta|conta corrente|account|account number)$"),
    ("desc2", r"\b(complemento|complementar|detalhes?|favorecido|beneficiario|destinatario|remetente|contraparte|nome|observacao|obs|info|informacoes|memo)\b"),
    ("desc", r"\b(descricao|historico|lancamento|lancamentos|title|titulo|description|estabelecimento|transacao|movimentacao|discriminacao|narrativa|details|transaction type)\b"),
    ("hora", r"\b(hora|horario|time)\b"),
    ("moeda", r"\b(moeda|currency)\b"),
    ("taxa", r"\b(fee|fees|tarifa)\b"),
]
DATE_PENALTY = r"balancete|contabil|vencimento|pagamento|liquidacao|processamento|efetivacao|completed|competencia|valuta|confirmacao"
CARD_HEADER_HINTS = {"cartao_fim", "cartao_nome", "parcela", "parc_n", "parc_t", "estrangeiro"}


# ---------------------------------------------------------------------------
# Células: datas e valores
# ---------------------------------------------------------------------------
def _h(text: str) -> str:
    """Nome de coluna normalizado: minúsculo, sem acento e sem pontuação."""
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9$ ]+", " ", normalize_text(text))).strip()


def _year(y: str) -> int:
    n = int(y)
    return n if len(y) == 4 else (2000 + n if n < 70 else 1900 + n)


def _mk(y: int, m: int, d: int) -> date | None:
    try:
        return date(y, m, d)
    except ValueError:
        return None


def looks_date(v: str) -> bool:
    s = normalize_text(v)
    if not s or len(s) > 40:
        return False
    if RE_DMY.match(s) or RE_YMD.match(s):
        return True
    m = RE_COMPACT.match(s)
    if m:
        return 1 <= int(m.group(2)) <= 12 and 1 <= int(m.group(3)) <= 31
    m = RE_DM.match(s)
    if m:
        return 1 <= int(m.group(1)) <= 31 and 1 <= int(m.group(2)) <= 12
    m = RE_TXT.match(s) or RE_TXT_US.match(s)
    if m:
        word = m.group(2) if RE_TXT.match(s) else m.group(1)
        return word[:3] in MONTHS
    return False


class DateReader:
    """Lê as datas de uma coluna com uma ordem única (dia/mês ou mês/dia) decidida pela coluna inteira."""

    def __init__(self, values: list[str], ref: date, serial: bool = False):
        a_big = b_big = False
        for v in values:
            m = RE_DMY.match(normalize_text(v)) or RE_DM.match(normalize_text(v))
            if m:
                a_big |= int(m.group(1)) > 12
                b_big |= int(m.group(2)) > 12
        self.order = "mdy" if b_big and not a_big else "dmy"
        self.ref = ref
        self.serial = serial
        self.sem_ano = False

    def _no_year(self, m: int, d: int) -> date | None:
        self.sem_ano = True
        x = _mk(self.ref.year, m, d)
        if x and x > self.ref + timedelta(days=45):
            x = _mk(self.ref.year - 1, m, d)
        return x

    def parse(self, v: str) -> date | None:
        s = normalize_text(v)
        if not s:
            return None
        m = RE_DMY.match(s)
        if m:
            a, b, y = int(m.group(1)), int(m.group(2)), _year(m.group(3))
            return _mk(y, b, a) if self.order == "dmy" else _mk(y, a, b)
        m = RE_YMD.match(s)
        if m:
            return _mk(int(m.group(1)), int(m.group(2)), int(m.group(3)))
        m = RE_COMPACT.match(s)
        if m:
            return _mk(int(m.group(1)), int(m.group(2)), int(m.group(3)))
        m = RE_TXT.match(s)
        if m and m.group(2)[:3] in MONTHS:
            mo, d = MONTHS[m.group(2)[:3]], int(m.group(1))
            return _mk(_year(m.group(3)), mo, d) if m.group(3) else self._no_year(mo, d)
        m = RE_TXT_US.match(s)
        if m and m.group(1)[:3] in MONTHS:
            return _mk(int(m.group(3)), MONTHS[m.group(1)[:3]], int(m.group(2)))
        m = RE_DM.match(s)
        if m:
            a, b = int(m.group(1)), int(m.group(2))
            return self._no_year(b, a) if self.order == "dmy" else self._no_year(a, b)
        if self.serial and re.fullmatch(r"\d{5}", s) and 20000 < int(s) < 80000:
            return date(1899, 12, 30) + timedelta(days=int(s))
        return None


def _money_core(v: str) -> str:
    s = str(v or "").strip().lower().replace("−", "-").replace("–", "-").replace("\xa0", " ")
    s = re.sub(r"(r\$|us\$|u\$|brl|usd|\$)", "", s)
    return re.sub(r"\s+", "", s)


def is_money(v: str) -> bool:
    s = _money_core(v)
    if not s or not re.search(r"\d", s) or looks_date(v):
        return False
    return bool(re.fullmatch(r"[+\-]{0,2}\(?[+\-]?\d[\d.,]*\)?-?[dc]?", s)) and len(re.sub(r"\D", "", s)) <= 13


def number_format(values: list[str]) -> str:
    """'BR' (1.234,56) ou 'US' (1,234.56) pela coluna inteira."""
    br = us = 0
    for v in values:
        core = re.sub(r"[^\d,.]", "", _money_core(v))
        if re.search(r",\d{1,2}$", core) or re.search(r"\.\d{3},", core):
            br += 1
        elif re.search(r"\.\d{1,2}$", core) or re.search(r",\d{3}\.", core):
            us += 1
    return "US" if us > br else "BR"


def to_number(v: str, fmt: str) -> float:
    s = _money_core(v).rstrip("+").lstrip("+")
    if fmt == "BR" and "," not in s and re.fullmatch(r"[\-(]*\d{1,3}(\.\d{3})+\)?-?[dc]?", s):
        s = s.replace(".", "")  # 1.234 é mil duzentos e trinta e quatro
    return parse_number(s, fmt)


def _tipo_sign(v: str) -> int | None:
    n = normalize_text(v).strip(" .")
    if not n:
        return None
    first = n.split()[0]
    if n in DEBIT_WORDS or first in DEBIT_WORDS:
        return -1
    if n in CREDIT_WORDS or first in CREDIT_WORDS:
        return 1
    return None


def _parcela(v: str) -> tuple[int, int] | None:
    n = normalize_text(v)
    m = re.search(r"(\d{1,2})\s*(?:/|de|of)\s*(\d{1,2})", n)
    if not m:
        return None
    a, b = int(m.group(1)), int(m.group(2))
    return (a, b) if 1 <= a <= b <= 60 and b >= 2 else None


# ---------------------------------------------------------------------------
# Leitura da tabela
# ---------------------------------------------------------------------------
def _sniff(lines: list[str]) -> str:
    best, best_score = ",", -1
    sample = [ln for ln in lines if ln.strip()][:300]
    for sep in (";", "\t", ",", "|"):
        counts = [len(r) for r in csv.reader(sample, delimiter=sep)]
        multi = [c for c in counts if c >= 2]
        if not multi:
            continue
        mode, freq = Counter(multi).most_common(1)[0]
        score = freq * 100 + mode
        if score > best_score:
            best, best_score = sep, score
    return best


def _is_data_row(cells: list[str]) -> bool:
    has_date = any(looks_date(c) for c in cells if c)
    has_num = any(is_money(c) for c in cells if c and not looks_date(c))
    return has_date and has_num


def _header_like(cells: list[str]) -> bool:
    ne = [c for c in cells if c.strip()]
    if len(ne) < 2 or any(looks_date(c) for c in ne):
        return False
    letters = sum(1 for c in ne if re.search(r"[A-Za-zÀ-ÿ]", c))
    money = sum(1 for c in ne if is_money(c))
    return letters >= max(2, len(ne) * 0.6) and money <= len(ne) // 3


def _fix_split_decimals(row: list[str], width: int) -> list[str]:
    """CSV separado por vírgula com vírgula decimal sem aspas: '-50,00' vira duas células."""
    if len(row) <= width:
        return row
    for j in range(len(row) - 1):
        if re.fullmatch(r"[+\-]?(r\$\s*)?\d{1,3}(\.\d{3})*", row[j].strip().lower()) and re.fullmatch(r"\d{2}", row[j + 1].strip()):
            return _fix_split_decimals(row[:j] + [row[j] + "," + row[j + 1]] + row[j + 2:], width)
    return row


@dataclass
class Col:
    i: int
    nome: str
    h: str
    vals: list[str]
    fill: float = 0.0
    date: float = 0.0
    money: float = 0.0
    dec: float = 0.0
    letters: float = 0.0
    distinct: float = 0.0
    dc: float = 0.0
    longint: float = 0.0
    neg: float = 0.0


def _stats(i: int, nome: str, rows: list[list[str]]) -> Col:
    vals = [(r[i].strip() if i < len(r) else "") for r in rows]
    ne = [v for v in vals if v]
    c = Col(i=i, nome=nome, h=_h(nome), vals=ne)
    if not rows:
        return c
    c.fill = len(ne) / len(rows)
    if ne:
        k = len(ne)
        c.date = sum(1 for v in ne if looks_date(v)) / k
        c.money = sum(1 for v in ne if is_money(v)) / k
        c.dec = sum(1 for v in ne if re.search(r"[.,]\d{2}\)?\s*-?[dc]?$", _money_core(v))) / k
        c.letters = sum(1 for v in ne if re.search(r"[A-Za-zÀ-ÿ]{2}", v)) / k
        c.distinct = len(set(ne)) / k
        c.dc = sum(1 for v in ne if _tipo_sign(v) is not None and len(normalize_text(v)) <= 12) / k
        c.longint = sum(1 for v in ne if re.fullmatch(r"\d{6,}", v.strip())) / k
        c.neg = sum(1 for v in ne if re.search(r"^\s*[\-−(]|-\s*$|\bd$", v.strip().lower())) / k
    return c


@dataclass
class Leitura:
    """Resultado do leitor automático."""
    cab: list[str]
    amostra: list[list[str]]
    total: int
    papeis: dict[str, int]
    mapa: dict
    linhas: list[dict]
    origem: dict
    fontes: dict[str, dict]
    tipo: str | None
    ok: bool
    avisos: list[str] = field(default_factory=list)
    ignoradas: int = 0
    sinal: str = "valor"
    descricao: list[int] = field(default_factory=list)
    preambulo: list[str] = field(default_factory=list)

    @property
    def multi(self) -> bool:
        return len(self.fontes) > 1

    def resumo(self) -> dict:
        nomes = {k: self.cab[i] for k, i in self.papeis.items() if 0 <= i < len(self.cab)}
        if self.descricao:
            nomes["descricao"] = " + ".join(self.cab[i] for i in self.descricao if i < len(self.cab))
        return {"colunas": nomes, "sinal": self.sinal, "tipo": self.tipo, "fontes": len(self.fontes), "avisos": self.avisos,
                "ignoradas": self.ignoradas}


def _role_of(h: str) -> str | None:
    for role, pattern in ROLE_NAMES:
        if re.search(pattern, h):
            return role
    return None


def _assign(cols: list[Col], has_header: bool) -> tuple[dict[str, int], list[int], list[str]]:
    """Papel de cada coluna: pelo nome (conferido pelo conteúdo) e, para o que faltar, só pelo conteúdo."""
    avisos: list[str] = []
    roles: dict[str, list[Col]] = {}
    for c in cols:
        role = _role_of(c.h) if has_header and c.h else None
        if role == "data" and c.date < 0.8:
            role = "valor" if re.search(r"\bvalor\b", c.h) and c.money >= 0.8 else None
        if role in ("valor", "saldo", "estrangeiro") and c.vals and c.money < 0.8:
            role = None
        if role in ("credito", "debito"):
            if c.vals and c.money < 0.8:
                role = "tipo" if c.dc >= 0.9 else None
        if role == "tipo" and c.dc < 0.9:
            role = "info"
        if role in ("desc", "desc2") and c.vals and c.letters < 0.5 and c.money >= 0.8:
            role = None
        if role == "ext" and c.vals and (c.distinct < 0.98 or any(re.search(r"e\+\d", v.lower()) for v in c.vals) or c.fill < 0.9):
            role = "ext_fraco"
        if role:
            roles.setdefault(role, []).append(c)

    def pick(role: str) -> Col | None:
        lst = roles.get(role) or []
        if not lst:
            return None
        if role == "data":
            lst = sorted(lst, key=lambda c: (bool(re.search(DATE_PENALTY, c.h)), c.i))
        if role == "valor":
            lst = sorted(lst, key=lambda c: (not re.search(r"r\$|brl|reais|liquido|net", c.h), c.i))
        return lst[0]

    out: dict[str, int] = {}
    for role in ("data", "valor", "credito", "debito", "tipo", "saldo", "ext", "cat", "subcat", "parcela", "parc_n", "parc_t",
                 "status", "origem", "inst", "ag", "conta", "cartao_fim", "cartao_nome", "estrangeiro"):
        c = pick(role)
        if c is not None:
            out[role] = c.i
    descs = sorted(roles.get("desc", []), key=lambda c: c.i) + sorted(roles.get("desc2", []), key=lambda c: c.i)
    used = set(out.values())

    # Sem nome que ajude: pelo conteúdo
    free = [c for c in cols if c.i not in used and c not in descs and c.vals]
    if "data" not in out:
        cand = [c for c in free if c.date >= 0.8 and c.fill >= 0.8]
        if cand:
            out["data"] = cand[0].i
            used.add(cand[0].i)
            avisos.append(f"Coluna de data identificada pelo conteúdo: {cand[0].nome or 'coluna ' + str(cand[0].i + 1)}.")
    free = [c for c in cols if c.i not in used and c not in descs and c.vals]
    if "valor" not in out and "credito" not in out and "debito" not in out:
        nums = [c for c in free if c.money >= 0.9 and c.date < 0.2 and c.longint < 0.5 and c.distinct > 0.05]
        sparse = [c for c in nums if 0.05 < c.fill < 0.95]
        full = [c for c in nums if c.fill >= 0.95 and c.dec >= 0.5]
        if len(sparse) >= 2 and not full:
            a, b = sparse[0], sparse[1]
            # colunas complementares: cada linha preenche só uma delas
            out["credito"], out["debito"] = (a.i, b.i) if a.neg <= b.neg else (b.i, a.i)
            avisos.append("Colunas de entrada e saída identificadas pelo conteúdo.")
        elif full:
            out["valor"] = full[0].i
            if len(full) > 1 and "saldo" not in out:
                out["_ambiguo"] = full[1].i
            avisos.append(f"Coluna de valor identificada pelo conteúdo: {full[0].nome or 'coluna ' + str(full[0].i + 1)}.")
        used |= {v for v in out.values()}
    if "tipo" not in out:
        cand = [c for c in cols if c.i not in used and c not in descs and c.vals and c.dc >= 0.95 and len(set(normalize_text(v) for v in c.vals)) <= 4]
        if cand:
            out["tipo"] = cand[0].i
    used = set(out.values())
    if not descs:
        txt = [c for c in cols if c.i not in used and c.vals and c.letters >= 0.6 and c.date < 0.5]
        if txt:
            best = max(txt, key=lambda c: (c.distinct * min(1.0, sum(len(v) for v in c.vals) / len(c.vals) / 12), -c.i))
            descs = [best]
            if has_header:
                avisos.append(f"Coluna de descrição identificada pelo conteúdo: {best.nome}.")
    if not {"parcela", "parc_n", "parc_t"} & set(out):
        for c in roles.get("info", []):
            if sum(1 for v in c.vals if _parcela(v)) >= 1 and all(_parcela(v) or not re.search(r"\d", v) for v in c.vals):
                out["parcela"] = c.i
                break
    desc_idx = [c.i for c in descs if c.i not in set(out.values())]
    return out, desc_idx, avisos


def _resolve_balance(papeis: dict, rows: list[list[str]], avisos: list[str]) -> None:
    """Duas colunas numéricas sem nome que ajude: a que acumula a outra linha a linha é o saldo."""
    a_i, b_i = papeis["valor"], papeis["_ambiguo"]
    fa, fb = number_format([r[a_i] for r in rows if a_i < len(r)]), number_format([r[b_i] for r in rows if b_i < len(r)])
    try:
        A = [to_number(r[a_i], fa) for r in rows]
        B = [to_number(r[b_i], fb) for r in rows]
    except (StatementParseError, IndexError):
        return
    n = max(1, len(rows) - 1)

    def acc(x: list[float], y: list[float]) -> int:
        """Quantas vezes y[i] - y[i-1] é ±x[i] (ordem crescente) ou ±x[i-1] (decrescente)."""
        up = sum(1 for i in range(1, len(y)) if abs(abs(y[i] - y[i - 1]) - abs(x[i])) < 0.011)
        down = sum(1 for i in range(1, len(y)) if abs(abs(y[i] - y[i - 1]) - abs(x[i - 1])) < 0.011)
        return max(up, down)

    if acc(A, B) >= 0.8 * n:
        papeis["saldo"] = papeis.pop("_ambiguo")
    elif acc(B, A) >= 0.8 * n:
        papeis["saldo"], papeis["valor"] = a_i, papeis.pop("_ambiguo")
    else:
        return
    avisos.append("A coluna de saldo foi reconhecida porque acumula a de valor linha a linha.")


def _preamble_info(lines: list[list[str]], filename: str) -> dict:
    """Banco, agência, conta, titular, período e saldos escritos antes do cabeçalho (ou no nome do arquivo)."""
    info: dict = {"texto": ""}
    flat = [" ".join(c for c in r if c.strip()) for r in lines]
    info["texto"] = " | ".join(flat)
    # pares rótulo/valor: "Saldo anterior;1.234,56" ou "Agência: 1234"
    pairs: list[tuple[str, str]] = []
    for r in lines:
        ne = [c.strip() for c in r if c.strip()]
        for c in ne:
            m = re.match(r"^([^:]{2,40}):\s*(.+)$", c)
            if m:
                pairs.append((m.group(1), m.group(2)))
        if len(ne) >= 2 and not is_money(ne[0]):
            pairs.append((ne[0], ne[1]))
    # cabeçalho seguido de linha de valores (Mercado Pago: INITIAL_BALANCE;...;FINAL_BALANCE)
    for a, b in zip(lines, lines[1:]):
        if _header_like(a) and b and sum(1 for c in b if is_money(c)) >= max(1, len([c for c in b if c.strip()]) - 1):
            pairs.extend(zip(a, b))
    text = normalize_text(" ".join(flat) + " " + (filename or ""))
    for k, v in pairs:
        kn = _h(k)
        if re.search(r"\b(saldo anterior|saldo inicial|initial balance|opening balance)\b", kn) and is_money(v):
            info["saldo_ini"] = v
        elif re.search(r"\b(saldo final|saldo atual|saldo disponivel|final balance|closing balance|^saldo$)\b", kn) and is_money(v):
            info["saldo_fim"] = v
        elif re.search(r"\b(titular|nome|cliente|correntista|account holder)\b", kn) and re.search(r"[A-Za-zÀ-ÿ]{3}", v) and not re.search(r"\d{3}", v):
            info.setdefault("titular", re.sub(r"\s+", " ", v).strip())
    m = re.search(r"\bag(?:encia)?\.?\s*[:\-]?\s*(\d{3,5})(?:-\d)?\b", text)
    if m:
        info["ag"] = m.group(1)
    m = re.search(r"\bconta(?: corrente| poupanca| pagamento)?\s*(?:n[o.]?\s*)?[:\-]?\s*(\d[\d.\-]{3,15}[\dx])\b", text)
    if m:
        info["cc"] = re.sub(r"\D", "", m.group(1))
    m = re.search(r"(\d{2}/\d{2}/\d{4})\s*(?:a|ate|-|to)\s*(\d{2}/\d{2}/\d{4})", text)
    if m:
        info["periodo"] = (m.group(1), m.group(2))
    m = re.search(r"\b(?:final|terminado em|\*{2,}|x{4})\s*(\d{4})\b", text)
    if m:
        info["fim"] = m.group(1)
    info["inst"] = bank_from_text(" ".join(flat)) or bank_from_text(re.sub(r"[_\-.]", " ", filename or ""))
    m = re.search(r"\bbanco\s*[:\-]?\s*(\d{3})\b", text)
    if not info["inst"] and m and m.group(1) in BANK_CODES:
        info["inst"] = BANK_CODES[m.group(1)]
    if re.search(r"\b(fatura|cartao de credito|credit card|invoice)\b", text):
        info["tipo"] = "cartao"
    elif re.search(r"\b(extrato|conta corrente|conta pagamento|poupanca|statement|account)\b", text):
        info["tipo"] = "conta"
    return info


def _inst_name(raw: str) -> str:
    known = bank_from_text(raw)
    if known:
        return known
    s = re.sub(r"\s+", " ", raw or "").strip()
    return s.title() if s.isupper() or s.islower() else s


def _cod_of(inst: str | None) -> str | None:
    return next((c for c, n in BANK_CODES.items() if inst and bank_key(n) == bank_key(inst)), None)


def make_origin(tipo: str | None, inst: str | None, ag: str = "", cc: str = "", fim: str | None = None, **extra) -> dict:
    """Origem no formato usado pelo importador (mesmas chaves de origin.detect_origin)."""
    o = {"tipo": tipo, "inst": inst, "cod": _cod_of(inst), "ident": "", "chave": None, "saldo_ini": None, "data_saldo_ini": None,
         "saldo_fim": None, "data_saldo_fim": None, "data_arquivo": None, "fim": fim}
    if inst and tipo == "conta":
        o["chave"] = f"{bank_key(inst)}:conta:{cc}" if cc else f"{bank_key(inst)}:conta"
        o["ident"] = (f"Ag. {ag} · " if ag else "") + f"Conta ••••{cc[-4:]}" if cc else ""
        o["cc"] = cc
    elif inst and tipo == "cartao":
        o["chave"] = f"{bank_key(inst)}:cartao"
    o.update(extra)
    return o


def ler(raw: bytes, filename: str = "", mapa: dict | None = None, hoje: date | None = None) -> Leitura:
    """Lê um CSV de qualquer banco. `mapa` ({d, desc, v, ext, inverter}) força as colunas escolhidas pelo usuário."""
    hoje = hoje or date.today()
    text = decode_bytes(raw).replace("\r\n", "\n").replace("\r", "\n")
    lines = text.split("\n")
    sep = None
    first = next((i for i, ln in enumerate(lines) if ln.strip()), 0)
    m = re.fullmatch(r'"?sep=(.)"?', lines[first].strip(), re.I) if lines else None
    if m:
        sep = m.group(1)
        lines = lines[:first] + lines[first + 1:]
        text = "\n".join(lines)
    sep = sep or _sniff(lines)
    table = [[c.strip() for c in r] for r in csv.reader(io.StringIO(text), delimiter=sep)]
    table = [r for r in table if any(c for c in r)]
    if not table:
        raise StatementParseError("O arquivo está vazio.")

    # ----- cabeçalho e início dos dados -----
    flags = [_is_data_row(r) for r in table]
    start = None
    for i in range(len(table)):
        window = flags[i:i + 3]
        if flags[i] and sum(window) >= min(2, len(window)):
            start = i
            break
    if start is None:
        start = next((i for i, f in enumerate(flags) if f), None)
    if start is None:
        raise StatementParseError("Não encontrei lançamentos no arquivo: nenhuma linha tem data e valor.")
    head_i = next((j for j in range(start - 1, max(-1, start - 4), -1) if _header_like(table[j])), None)
    has_header = head_i is not None
    if sep == ",":
        ref_w = len(table[head_i]) if has_header else Counter(len(r) for r in table[start:start + 50]).most_common()[-1][0]
        table = table[:start] + [_fix_split_decimals(r, ref_w) for r in table[start:]]
    width = Counter(len(r) for r in table[start:start + 50]).most_common(1)[0][0]
    if has_header:
        cab = table[head_i] + [""] * max(0, width - len(table[head_i]))
        preamble = table[:head_i]
    else:
        cab = [f"Coluna {k + 1}" for k in range(width)]
        preamble = table[:start]
    width = max(width, len(cab))
    body = table[start:]
    data_rows = [r for r in body if _is_data_row(r)]
    last_data = max(k for k, r in enumerate(body) if _is_data_row(r))
    cols = [_stats(k, cab[k] if k < len(cab) else "", data_rows[:400]) for k in range(width)]
    papeis, desc_idx, avisos = _assign(cols, has_header)
    if "_ambiguo" in papeis:
        _resolve_balance(papeis, data_rows, avisos)
    if not has_header:
        avisos.insert(0, "O arquivo não tem cabeçalho: as colunas foram identificadas pelo conteúdo.")
    pre = _preamble_info(preamble, filename)

    # ----- escolhas do usuário -----
    inverter = False
    if mapa:
        mp = {k: int(v) for k, v in mapa.items() if k in ("d", "desc", "v", "ext") and v is not None and str(v).lstrip("-").isdigit()}
        if mp.get("d", -1) >= 0:
            papeis["data"] = mp["d"]
        if mp.get("v", -1) >= 0:
            papeis["valor"] = mp["v"]
            for k in ("credito", "debito", "tipo", "_ambiguo"):
                papeis.pop(k, None)
        if mp.get("desc", -1) >= 0:
            desc_idx = [mp["desc"]] + [i for i in desc_idx if i != mp["desc"] and i not in (mp.get("d"), mp.get("v"))][:1]
        if "ext" in mp:
            if mp["ext"] >= 0:
                papeis["ext"] = mp["ext"]
            else:
                papeis.pop("ext", None)
        inverter = bool(mapa.get("inverter"))
        avisos = [a for a in avisos if "identificada pelo conteúdo" not in a]

    di = papeis.get("data")
    ref = hoje
    if pre.get("periodo"):
        ref = DateReader([], hoje).parse(pre["periodo"][1]) or hoje
    dates = DateReader([r[di] for r in data_rows if di is not None and di < len(r)], ref, serial=has_header)
    if dates.order == "mdy":
        avisos.append("Datas no formato mês/dia (o arquivo tem dias acima de 12 na segunda posição).")
    fmt = {k: number_format([r[k] for r in data_rows if k < len(r)]) for k in range(width)}

    def cell(r: list[str], role: str) -> str:
        k = papeis.get(role)
        return r[k].strip() if k is not None and 0 <= k < len(r) else ""

    # ----- lançamentos -----
    rows: list[dict] = []
    saldo_seq: list[tuple[dict | None, float]] = []
    saldos: dict = {}
    ignoradas = 0
    head_norm = [_h(c) for c in cab]
    secao_futura = False
    fim_dados = False
    for idx, (line_no, r) in enumerate(enumerate(body, start=start + 1)):
        if [_h(c) for c in r[:len(head_norm)]] == head_norm[:len(r)] and has_header:
            continue  # cabeçalho repetido (quebra de página)
        ne = [c for c in r if c.strip()]
        raw_d = cell(r, "data")
        descs = [r[k].strip() for k in desc_idx if k < len(r) and r[k].strip()]
        valores = [cell(r, x) for x in ("valor", "credito", "debito")]
        tem_valor = any(v and is_money(v) for v in valores)
        # título de seção ("Lançamentos futuros") ou nota de rodapé
        if len(ne) == 1 and not tem_valor and not looks_date(ne[0]) and (r[0].strip() == ne[0]):
            secao_futura = bool(re.search(r"futur|agendad|programad", normalize_text(ne[0])))
            if rows and not secao_futura:
                fim_dados = True
            continue
        d = dates.parse(raw_d) if raw_d else None
        desc_txt = " ".join(descs)
        nd = normalize_text(desc_txt)
        if not raw_d and not tem_valor:
            # descrição continuada na linha de baixo
            if rows and descs and not fim_dados:
                rows[-1]["banco"] = (rows[-1]["banco"] + " — " + " ".join(descs)).strip(" —")
            continue
        if fim_dados and d is None:
            ignoradas += 1
            continue
        if re.search(RE_TOTAL_ROW, nd) or (not descs and re.search(RE_TOTAL_ROW, normalize_text(raw_d))):
            ignoradas += 1
            continue
        if d is None and raw_d and not looks_date(raw_d) and not any(valores) and idx > last_data:
            ignoradas += 1  # nota de rodapé depois do último lançamento (sem nada na coluna de valor)
            continue
        # valor e sinal
        v = None
        erro = None
        raw_v = cell(r, "valor") or " / ".join(x for x in valores[1:] if x)
        try:
            if "valor" in papeis:
                txt = cell(r, "valor")
                if not txt or not re.search(r"\d", txt):
                    raise StatementParseError("vazio")
                v = to_number(txt, fmt[papeis["valor"]])
                if "tipo" in papeis:
                    s = _tipo_sign(cell(r, "tipo"))
                    if s is not None:
                        v = abs(v) * s
            else:
                cr, db = cell(r, "credito"), cell(r, "debito")
                if not re.search(r"\d", cr + db):
                    raise StatementParseError("vazio")
                vc = abs(to_number(cr, fmt[papeis["credito"]])) if cr and "credito" in papeis else 0.0
                vd = abs(to_number(db, fmt[papeis["debito"]])) if db and "debito" in papeis else 0.0
                v = round(vc - vd, 2)
        except StatementParseError:
            erro = "Valor inválido"
        if re.search(RE_SALDO_ROW, nd) and len(nd.split()) <= 6 and not re.search(r"\b(pix|transf|ted|doc|resgate|aplicacao)\b", nd):
            sc = cell(r, "saldo")
            if (v is None or erro) and sc and is_money(sc):
                v, erro = to_number(sc, fmt[papeis["saldo"]]), None
            if v is not None and d is not None:
                saldo_seq.append((None, v))
                if re.search(r"anterior|inicial", nd):
                    saldos.setdefault("saldo_ini", (v, d))
                else:
                    saldos["saldo_fim"] = (v, d)
            ignoradas += 1
            continue
        if d is None and erro is None:
            erro = "Data inválida"
        if erro is None and v is not None and abs(v) < 0.005:
            ignoradas += 1
            continue
        if erro is None and not descs:
            erro = "Sem descrição"
        status = normalize_text(cell(r, "status"))
        if status and re.search(CANCELLED, status):
            ignoradas += 1
            continue
        # descrição: principal + complementos (o número do cartão vira o final do cartão)
        principal, extras, fim = (descs[0] if descs else ""), [], None
        for x in descs[1:]:
            nx = normalize_text(x)
            mc = RE_CARD_TXT.match(nx)
            if mc:
                fim = mc.group("fim")
                continue
            if nx and nx not in normalize_text(principal) and normalize_text(principal) not in nx:
                extras.append(x)
            elif nx and normalize_text(principal) in nx and len(nx) > len(normalize_text(principal)):
                principal = x
        banco = " — ".join([principal] + extras)
        cf = cell(r, "cartao_fim")
        if cf and re.search(r"\d{4}", cf):
            fim = re.findall(r"\d{4}", cf)[-1]
        parc = None
        if "parc_n" in papeis or "parc_t" in papeis:
            try:
                a, b = int(re.sub(r"\D", "", cell(r, "parc_n")) or 0), int(re.sub(r"\D", "", cell(r, "parc_t")) or 0)
                if 1 <= a <= b <= 60 and b >= 2:
                    parc = (a, b)
            except ValueError:
                parc = None
        elif "parcela" in papeis:
            parc = _parcela(cell(r, "parcela"))
        cat = cell(r, "cat")
        sub = cell(r, "subcat")
        row = {"pos": 0, "linha": line_no, "d": d.isoformat() if d else None, "banco": banco or principal, "v": round(v, 2) if v is not None else None,
               "ext": "", "cat_banco": " › ".join(x for x in (cat, sub) if x) or None, "erro": erro, "raw_d": raw_d, "raw_v": raw_v,
               "parc": parc, "fim": fim, "agendado": bool(secao_futura or (status and re.search(PENDING, status))),
               "_fonte": (cell(r, "origem"), cell(r, "inst"), cell(r, "ag"), cell(r, "conta")),
               "_ext": cell(r, "ext"), "_saldo": cell(r, "saldo")}
        rows.append(row)
        if row["_saldo"] and is_money(row["_saldo"]) and v is not None:
            saldo_seq.append((row, to_number(row["_saldo"], fmt[papeis["saldo"]])))

    if not rows:
        raise StatementParseError("Não encontrei lançamentos no arquivo.")
    validos = [x for x in rows if not x["erro"]]

    # ----- várias contas e cartões no mesmo arquivo -----
    fontes: dict[str, dict] = {}
    if any(k in papeis for k in ("inst", "origem", "conta")):
        for x in rows:
            origem, inst, ag, cc = x.pop("_fonte")
            no = normalize_text(origem)
            tipo = "cartao" if re.search(r"cartao|credito|card|fatura", no) else "conta"
            if not origem and not cc and x["fim"]:
                tipo = "cartao"
            nome = _inst_name(inst) if inst else (pre.get("inst") or "Banco")
            ccd = re.sub(r"\D", "", cc).lstrip("0") if tipo == "conta" else ""
            agd = re.sub(r"\D", "", ag).lstrip("0") if tipo == "conta" else ""
            key = f"{tipo}|{bank_key(nome) or 'banco'}|{agd}|{ccd}"
            f = fontes.setdefault(key, {"tipo": tipo, "inst": nome or None, "ag": agd, "cc": ccd, "fins": Counter(), "linhas": 0})
            f["linhas"] += 1
            if x["fim"]:
                f["fins"][x["fim"]] += 1
            x["fonte"] = key
    else:
        for x in rows:
            x.pop("_fonte")

    # ----- sinal -----
    sinal = "tipo" if "tipo" in papeis and "valor" in papeis else "debcred" if "valor" not in papeis else "valor"
    tipo_arq = None
    if not fontes or len(fontes) == 1:
        card = acct = 0
        names = {k for k in papeis}
        card += 2 * len(names & CARD_HEADER_HINTS)
        acct += 2 if "saldo" in papeis else 0
        if pre.get("tipo") == "cartao":
            card += 3
        elif pre.get("tipo") == "conta":
            acct += 3
        nn_all = [normalize_text(x["banco"]) for x in validos]
        if validos and sum(1 for t in nn_all if re.search(r"\b(pix|ted|doc|transferencia|saque|deposito|boleto|salario)\b", t)) / len(validos) > 0.1:
            acct += 2
        pos = [x for x in validos if x["v"] > 0]
        pays = [x for x in validos if re.search(RE_PAY_CARD, normalize_text(x["banco"]))]
        if sinal == "valor" and validos:
            share_pos = len(pos) / len(validos)
            if pays and all(x["v"] < 0 for x in pays) and share_pos >= 0.6:
                card += 4
            elif pays and all(x["v"] > 0 for x in pays) and share_pos <= 0.4:
                card += 3
            if share_pos >= 0.8 and not pays:
                card += 1
        if fontes:
            only = next(iter(fontes.values()))
            tipo_arq = only["tipo"]
        else:
            tipo_arq = "cartao" if card >= 3 and card > acct else "conta"
        if tipo_arq == "cartao" and sinal == "valor" and validos and len(pos) / len(validos) >= 0.5 and not fontes:
            inverter = not inverter if mapa else True
            if not mapa:
                avisos.append("Fatura de cartão com compras positivas: o sinal foi invertido (compras viram gastos).")
    if inverter:
        for x in rows:
            if x["v"] is not None:
                x["v"] = round(-x["v"], 2)

    # Conferência pelo saldo: inverte tudo se o saldo só fecha com o sinal trocado
    seq = [(x, s) for x, s in saldo_seq]
    fit = {"asc": 0, "asc_inv": 0, "desc": 0, "desc_inv": 0}
    if len(seq) >= 3 and not mapa:
        n = 0
        for (r0, s0), (r1, s1) in zip(seq, seq[1:]):
            dlt = round(s1 - s0, 2)
            if r1 is not None:
                n += 1
                fit["asc"] += abs(dlt - r1["v"]) < 0.011
                fit["asc_inv"] += abs(dlt + r1["v"]) < 0.011
            if r0 is not None:
                fit["desc"] += abs(-dlt - r0["v"]) < 0.011
                fit["desc_inv"] += abs(-dlt + r0["v"]) < 0.011
        good, bad = max(fit["asc"], fit["desc"]), max(fit["asc_inv"], fit["desc_inv"])
        if bad > good and bad >= 0.6 * max(1, n):
            for x in rows:
                if x["v"] is not None:
                    x["v"] = round(-x["v"], 2)
            avisos.append("O sinal dos valores foi corrigido pela coluna de saldo.")
    if seq:
        last = max((p for p in seq if p[0] is not None and p[0]["d"]), key=lambda p: (p[0]["d"], p[0]["linha"] if fit["asc"] >= fit["desc"] else -p[0]["linha"]), default=None)
        if last and "saldo_fim" not in saldos:
            saldos["saldo_fim"] = (last[1], date.fromisoformat(last[0]["d"]))

    # ----- identificador do banco: só se for único -----
    exts = [x["_ext"] for x in rows]
    use_ext = "ext" in papeis and all(exts) and len(set(exts)) == len(exts)
    for x in rows:
        e = x.pop("_ext")
        x["ext"] = e if use_ext else ""
        x.pop("_saldo", None)

    # ----- confiança -----
    ok = True
    if "data" not in papeis or not desc_idx or not ({"valor", "credito", "debito"} & set(papeis)):
        ok = False
        avisos.append("Não foi possível identificar data, descrição e valor com segurança.")
    if "_ambiguo" in papeis and not mapa:
        ok = False
        avisos.append(f"Há duas colunas que podem ser o valor ({cab[papeis['valor']] or 'coluna ' + str(papeis['valor'] + 1)} e "
                      f"{cab[papeis['_ambiguo']] or 'coluna ' + str(papeis['_ambiguo'] + 1)}): confira qual é a do lançamento.")
    if not validos or len(rows) - len(validos) > max(1, 0.1 * len(rows)):
        ok = False
        avisos.append(f"{len(rows) - len(validos)} de {len(rows)} linhas não puderam ser lidas.")
    if ok and not mapa and sinal == "valor" and tipo_arq == "conta" and validos and all(x["v"] >= 0 for x in validos) and len(validos) >= 3:
        ok = False
        avisos.append("Todos os valores são positivos e não há coluna de tipo (D/C) nem de saldo: não dá para saber o que é entrada e saída.")
    if mapa:
        ok = True

    # ----- origem -----
    def _sd(key: str) -> dict:
        if key in saldos:
            return {key: round(saldos[key][0], 2), "data_" + key: saldos[key][1].isoformat()}
        raw_s = pre.get(key)
        if raw_s:
            try:
                return {key: round(to_number(raw_s, number_format([raw_s])), 2)}
            except StatementParseError:
                return {}
        return {}

    if fontes:
        for k, f in fontes.items():
            fim = f["fins"].most_common(1)[0][0] if f["fins"] else None
            f["origem"] = make_origin(f["tipo"], f["inst"], f["ag"], f["cc"], fim=fim, fins=sorted(f["fins"]))
            f["fins"] = sorted(f["fins"])
    fins = Counter(x["fim"] for x in rows if x.get("fim"))
    origem = make_origin(tipo_arq, pre.get("inst"), pre.get("ag", ""), pre.get("cc", ""),
                         fim=pre.get("fim") or (fins.most_common(1)[0][0] if fins else None), titular=pre.get("titular"),
                         fins=sorted(fins))
    if not pre.get("inst"):
        origem["tipo"] = None  # sem saber o banco, o assistente pergunta o destino
        origem["tipo_provavel"] = tipo_arq
    origem.update(_sd("saldo_ini"))
    origem.update(_sd("saldo_fim"))
    if len(fontes) == 1 and next(iter(fontes.values()))["inst"] != "Banco":
        only = next(iter(fontes.values()))["origem"]
        only.update({k: v for k, v in origem.items() if k.startswith(("saldo", "data_saldo")) or k == "titular"})
        if not only.get("fim"):
            only["fim"], only["fins"] = origem.get("fim"), origem.get("fins")
        origem = only

    if dates.sem_ano:
        avisos.append(f"As datas não têm ano: usado o ano de {ref.year} (pelo período do extrato ou pela data de hoje).")
    if ignoradas:
        avisos.append(f"{ignoradas} linha(s) de saldo, total, valor zero ou cancelada(s) não viraram lançamento.")

    sugestao = {"d": papeis.get("data", 0), "desc": desc_idx[0] if desc_idx else 0,
                "v": papeis.get("valor", papeis.get("debito", 0)), "ext": papeis.get("ext", -1) if use_ext else -1}
    for i, x in enumerate(rows, start=1):
        x["pos"] = i
    return Leitura(cab=cab, amostra=data_rows[:5], total=len(rows), papeis={k: v for k, v in papeis.items() if not k.startswith("_")},
                   mapa=sugestao, linhas=rows, origem=origem, fontes=fontes if len(fontes) > 1 else {}, tipo=tipo_arq,
                   ok=ok, avisos=avisos, ignoradas=ignoradas, sinal=sinal, descricao=desc_idx, preambulo=[" ".join(r) for r in preamble][:10])


def rotulo(leitura: Leitura) -> str:
    if leitura.multi:
        return f"CSV com {len(leitura.fontes)} contas e cartões (leitura automática)"
    inst = leitura.origem.get("inst")
    kind = "fatura de cartão" if leitura.tipo == "cartao" else "extrato"
    return f"CSV {inst + ' · ' if inst else ''}{kind} (leitura automática)"
