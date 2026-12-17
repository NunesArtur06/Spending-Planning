"""
Análise de extratos importados.

Recebe as linhas lidas pelos parsers e o estado atual do usuário e devolve:
- cada linha classificada (tipo, categoria, vínculos) e com a situação na importação
  (novo, duplicado, revisar, inválido);
- as configurações que a importação sugere criar ou atualizar: conta e cartão do extrato,
  contas de destino de transferências próprias, cartão de débito, categoria de assinaturas,
  contas recorrentes (Pix agendado, boletos, assinaturas), aplicações e caixinhas,
  parcelas futuras e ajuste de saldo.

A análise é determinística: o mesmo arquivo, com os mesmos dados e as mesmas escolhas,
gera os mesmos identificadores. A confirmação (commit) refaz a análise com as escolhas
finais do usuário e grava tudo de uma vez.
"""

from __future__ import annotations

import calendar
import hashlib
import re
from collections import Counter, defaultdict
from datetime import date, datetime, timedelta
from statistics import median
from typing import Any

from app.services.parsers import PARSER_LABELS, detect_preset, get_parser
from app.services.parsers.base import (
    OccurrenceCounter,
    StatementParseError,
    clean_description,
    decode_bytes,
    normalize_text,
    parse_date_flex,
    parse_number,
    read_csv_rows,
)
from app.services.parsers.origin import BANK_CODES, PAYMENT_ACCOUNT_BANKS, bank_from_text, bank_key, detect_origin

SYSTEM_CATS = {"transf", "invest", "fatura", "ajuste", "semcat"}
ACTIVE = ("confirmado", "conciliado")
STOP = {"de", "da", "do", "das", "dos", "e", "a", "o"}

SUBS_CAT = {"id": "assinaturas", "nome": "Assinaturas e apps", "tipo": "despesa", "c": 7,
            "subs": ["Streaming", "Música", "Software e apps", "Nuvem", "Jogos", "Clubes"]}

# ---------------------------------------------------------------------------
# Regras de texto (aplicadas sobre o texto normalizado: minúsculo, sem acento e sem pontuação)
# ---------------------------------------------------------------------------
RE_OUT = r"\b(transferencia enviada|pix enviado|envio (de )?pix|pix emitido|ted enviada|doc enviado|transf enviada|transferencia para|pix para|pix agendado)\b"
RE_IN = r"\b(transferencia recebida|pix recebido|recebimento (de )?pix|ted recebida|doc recebido|transf recebida|transferencia de)\b"
RE_SAME = r"\b(mesma titularidade|entre contas|conta propria|contas proprias|transf(erencia)? entre|para minha conta|resgate de conta)\b"
RE_CARD_PAY_IN = r"\b(pagamento recebido|pagamento de fatura|pagamento fatura|pgto fatura|pagamento efetuado|pagto fatura|credito de pagamento)\b"
RE_CARD_PAY_OUT = (r"\b(pagamento (de |da |do )?fatura|pagto (de |da )?fatura|pgto (de |da )?fatura|pag fatura|pagamento (do |de )?cartao"
                   r"|pagto cartao|pgto cartao|fatura (do )?cartao|cartao de credito|ourocard|pagamento cartao credito)\b")
RE_REFUND = r"\b(estorno|estornad[oa]|devolucao|devolvid[oa]|reembolso|ressarcimento|cashback|chargeback|cancelamento de compra|compra cancelada)\b"
RE_DEBIT = r"^(compra no debito|compra com cartao|compra cartao|compra debito|compra no cartao de debito|debito visa|compra elo|compra maestro)\b"
RE_SALARY = r"\b(salario|folha de pagamento|pagamento de salario|remuneracao|pro labore|prolabore|vencimentos)\b"
RE_SCHEDULED = r"\b(agendad[oa]|agendamento|programad[oa]|recorrente)\b"
RE_REND = r"\b(rendimento|rendimentos|rend pago|juros sobre capital|dividendo|dividendos|provento|proventos|jcp|jscp)\b"
RE_RESG = r"\b(resgate|resgatado|resgatada|resgat|retirada|retirado|venda)\b"
RE_APL = r"\b(aplicacao|aplic|aplicado|aplicada|guardado|guardada|guardar|investimento|investido|deposito em|aporte)\b"
RE_FEES = r"\b(iof|juros|multa|encargo|encargos|anuidade|tarifa|cesta de servicos|pacote de servicos|mensalidade pacote)\b"

INV_PRODUCTS = [
    (r"\b(caixinha|caixinhas|cofrinho|cofrinhos|porquinho|dinheiro guardado|guardado na)\b", "Caixinha", "Renda fixa"),
    (r"\brdb\b", "RDB", "Renda fixa"),
    (r"\bcdb\b", "CDB", "Renda fixa"),
    (r"\blci\b", "LCI", "Renda fixa"),
    (r"\blca\b", "LCA", "Renda fixa"),
    (r"\b(tesouro|titulo publico|titulos publicos)\b", "Tesouro Direto", "Títulos públicos"),
    (r"\b(rende facil|aplic aut|aplicacao automatica|invest automatico|investimento automatico|bb rende)\b", "Aplicação automática", "Renda fixa"),
    (r"\b(poupanca)\b", "Poupança", "Poupança"),
    (r"\b(fundo|fundos|fic|fia)\b", "Fundos", "Fundos"),
]
BROKERS = [
    (r"\bnu ?invest\b|\beasynvest\b", "NuInvest"), (r"\bxp\b|\bxp invest", "XP Investimentos"), (r"\brico\b", "Rico"),
    (r"\bclear\b", "Clear"), (r"\bbtg\b", "BTG Pactual"), (r"\binter (dtvm|invest)\b", "Inter Invest"),
    (r"\bgenial\b", "Genial"), (r"\bagora invest|\bagora corretora\b", "Ágora"), (r"\borama\b", "Órama"),
    (r"\bwarren\b", "Warren"), (r"\bavenue\b", "Avenue"), (r"\btoro\b", "Toro"), (r"\bmodal\b", "Modal"),
    (r"\bcorretora\b|\bdtvm\b|\bctvm\b", "Corretora"),
]

# Assinaturas digitais: padrão → (nome, subcategoria)
SUBSCRIPTIONS = [
    (r"\bnetflix\b", "Netflix", "Streaming"), (r"\bspotify\b", "Spotify", "Música"), (r"\bdeezer\b", "Deezer", "Música"),
    (r"\b(amazon prime|prime video|primevideo|amazonprime)\b", "Amazon Prime", "Streaming"),
    (r"\bdisney\b", "Disney+", "Streaming"), (r"\b(hbo|hbomax|max com)\b", "Max", "Streaming"),
    (r"\bgloboplay\b", "Globoplay", "Streaming"), (r"\bparamount\b", "Paramount+", "Streaming"),
    (r"\b(youtube premium|youtube music|google youtube|youtubepremium)\b", "YouTube Premium", "Streaming"),
    (r"\bcrunchyroll\b", "Crunchyroll", "Streaming"), (r"\btwitch\b", "Twitch", "Streaming"), (r"\btidal\b", "Tidal", "Música"),
    (r"\b(apple com bill|apple com|itunes|icloud|apple music|apple tv)\b", "Apple", "Nuvem"),
    (r"\b(google one|google storage|google play|googleplay)\b", "Google", "Nuvem"),
    (r"\b(microsoft|office 365|microsoft 365|msft)\b", "Microsoft 365", "Software e apps"),
    (r"\b(xbox game pass|game pass|xbox)\b", "Xbox Game Pass", "Jogos"),
    (r"\b(playstation plus|ps plus|playstation network|psn)\b", "PlayStation Plus", "Jogos"),
    (r"\bnintendo\b", "Nintendo", "Jogos"), (r"\bsteam\b", "Steam", "Jogos"),
    (r"\badobe\b", "Adobe", "Software e apps"), (r"\bcanva\b", "Canva", "Software e apps"),
    (r"\bdropbox\b", "Dropbox", "Nuvem"), (r"\bnotion\b", "Notion", "Software e apps"),
    (r"\b(chatgpt|openai)\b", "ChatGPT", "Software e apps"), (r"\b(anthropic|claude ai|claude)\b", "Claude", "Software e apps"),
    (r"\bgithub\b", "GitHub", "Software e apps"), (r"\bduolingo\b", "Duolingo", "Software e apps"),
    (r"\b(linkedin)\b", "LinkedIn Premium", "Software e apps"), (r"\baudible\b", "Audible", "Streaming"),
    (r"\bkindle unlimited\b", "Kindle Unlimited", "Streaming"), (r"\b(uber one)\b", "Uber One", "Clubes"),
    (r"\b(ifood club|clube ifood)\b", "iFood Club", "Clubes"), (r"\b(meli|mercado livre nivel|meli plus)\b", "Meli+", "Clubes"),
    (r"\b(skeelo|ubook)\b", "Livros digitais", "Streaming"), (r"\bpatreon\b", "Patreon", "Clubes"),
    (r"\b(tinder|bumble)\b", "App de relacionamento", "Software e apps"),
]

# Categorias por palavra-chave: padrão → (categoria, subcategoria). A ordem importa.
CATEGORY_RULES = [
    (r"\b(uber eats|ifood|rappi|ze delivery|aiqfome|delivery|james delivery)\b", "restaurantes", "Delivery"),
    (r"\b(uber|99app|99 pop|99pop|cabify|indriver|taxi|99 tecnologia)\b", "transporte", "Aplicativo"),
    (r"\b(aluguel|imobiliaria|quinto andar|quintoandar)\b", "moradia", "Aluguel"),
    (r"\b(condominio|cond res|condom)\b", "moradia", "Condomínio"),
    (r"\biptu\b", "moradia", "IPTU"),
    (r"\b(energia|enel|cemig|copel|light sa|cpfl|eletropaulo|equatorial|neoenergia|coelba|celpe|cosern|energisa|elektro)\b", "casa", "Energia"),
    (r"\b(internet|fibra|vivo|claro|net servicos|oi fibra|tim live|tim|telefonica|algar|starlink)\b", "casa", "Internet"),
    (r"\b(sabesp|agua|saneamento|copasa|cedae|embasa|sanepar|casan|caesb|compesa)\b", "casa", "Água"),
    (r"\b(comgas|ultragaz|supergasbras|liquigas|gas natural)\b", "casa", ""),
    (r"\b(padaria|panificadora|panificacao)\b", "mercado", "Padaria"),
    (r"\b(feira|hortifruti|sacolao|quitanda)\b", "mercado", "Feira"),
    (r"\b(supermercado|supermerc|mercado|atacadao|atacado|assai|carrefour|pao de acucar|extra|dia brasil|zaffari|bistek|savegnago|guanabara|mart)\b", "mercado", "Supermercado"),
    (r"\b(restaurante|lanchonete|burger|mcdonalds|mc donalds|bk|subway|pizzaria|pizza|churrascaria|boteco|sushi|outback|madero|habibs|spoleto|giraffas|coco bambu|bar)\b", "restaurantes", "Restaurante"),
    (r"\b(cafe|cafeteria|starbucks|kopenhagen|cacau show)\b", "restaurantes", "Café"),
    (r"\b(posto|combustivel|shell|ipiranga|petrobras|br mania|auto posto|gasolina|etanol)\b", "transporte", "Combustível"),
    (r"\b(oficina|mecanica|autopecas|auto pecas|pneu|pneus|borracharia|funilaria)\b", "transporte", "Manutenção"),
    (r"\b(estacionamento|estapar|sem parar|conectcar|veloe|pedagio|zul digital)\b", "transporte", ""),
    (r"\b(metro|onibus|bilhete unico|cptm|sptrans|top recarga|recarga transporte|brt)\b", "transporte", ""),
    (r"\b(farmacia|drogaria|droga raia|drogasil|pacheco|pague menos|panvel|nissei|drogao)\b", "saude", "Farmácia"),
    (r"\b(clinica|consultorio|hospital|laboratorio|lab|medico|medica|odonto|dentista|exame|unimed|amil|sulamerica saude|hapvida|notredame|psicolog)\b", "saude", "Consultas"),
    (r"\b(academia|smart fit|smartfit|bluefit|gympass|wellhub|totalpass|crossfit|bodytech)\b", "saude", "Academia"),
    (r"\b(cinema|cinemark|kinoplex|ingresso|ingressos|sympla|eventim|ticketmaster|show|teatro)\b", "lazer", "Cinema"),
    (r"\b(hotel|pousada|airbnb|booking|decolar|latam|gol linhas|azul linhas|voegol|passagem|passagens|cvc|hostel|123milhas|maxmilhas)\b", "lazer", "Viagens"),
    (r"\b(curso|udemy|alura|coursera|escola|faculdade|universidade|colegio|mensalidade escolar|ead)\b", "educacao", "Cursos"),
    (r"\b(livraria|livro|livros|saraiva|leitura|estante virtual)\b", "educacao", "Livros"),
    (r"\b(renner|riachuelo|c a|cea|zara|hering|centauro|netshoes|nike|adidas|shein|youcom|marisa|pernambucanas)\b", "compras", "Vestuário"),
    (r"\b(apple store|samsung|kabum|fast shop|fastshop|dell|lenovo|positivo|eletronico|eletronicos)\b", "compras", "Eletrônicos"),
    (r"\b(amazon|mercado livre|mercadolivre|mercadopago|magalu|magazine luiza|americanas|shopee|aliexpress|casas bahia|ponto frio|submarino|temu)\b", "compras", ""),
    (r"\b(seguro|seguros|porto seguro|tokio marine|mapfre|allianz|suhai|youse|azul seguros|bradesco seguros)\b", "seguros", ""),
]
BANK_CATEGORY_MAP = {
    "restaurante": ("restaurantes", ""), "restaurantes": ("restaurantes", ""), "supermercado": ("mercado", "Supermercado"),
    "mercado": ("mercado", "Supermercado"), "transporte": ("transporte", ""), "saude": ("saude", ""), "educacao": ("educacao", ""),
    "lazer": ("lazer", ""), "vestuario": ("compras", "Vestuário"), "eletronicos": ("compras", "Eletrônicos"),
    "casa": ("casa", ""), "viagem": ("lazer", "Viagens"), "viagens": ("lazer", "Viagens"), "servicos": None, "outros": None,
}


# ---------------------------------------------------------------------------
# Utilitários
# ---------------------------------------------------------------------------
def _h(*parts: Any) -> str:
    return hashlib.sha1("|".join(str(p) for p in parts).encode("utf-8")).hexdigest()


def _nn(text: str) -> str:
    """Texto normalizado e sem pontuação, para as regras."""
    return re.sub(r"\s+", " ", re.sub(r"[^a-z0-9/ ]", " ", normalize_text(text))).strip()


def brl(x: float) -> str:
    return ("R$ " + f"{x:,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")).replace("R$ -", "−R$ ")


def _d(s: str) -> date:
    return date.fromisoformat(s)


def add_months(d: date, n: int) -> date:
    y, m = divmod(d.month - 1 + n, 12)
    y += d.year
    m += 1
    return date(y, m, min(d.day, calendar.monthrange(y, m)[1]))


def _title(s: str) -> str:
    words = s.split()
    return " ".join(w.lower() if (w.lower() in STOP and i) else w[:1].upper() + w[1:].lower() for i, w in enumerate(words))


def _words(s: str) -> list[str]:
    return [w for w in _nn(s).split() if w not in STOP and len(w) > 1 and not w.isdigit()]


def similarity(a: str, b: str) -> float:
    A = {w for w in _nn(a).split() if len(w) > 2}
    B = {w for w in _nn(b).split() if len(w) > 2}
    if not A or not B:
        return 0.0
    return len(A & B) / min(len(A), len(B))


def merchant_key(desc: str) -> str:
    """Chave do estabelecimento ou da pessoa: as três primeiras palavras significativas."""
    ws = [w for w in _words(desc) if not re.fullmatch(r"[a-z]?\d+[a-z]?", w)]
    return " ".join(ws[:3])


def same_person(name: str, holders: list[str]) -> bool:
    a = [w for w in _nn(name).split() if w not in STOP]
    if not a:
        return False
    for h in holders:
        b = [w for w in _nn(h).split() if w not in STOP]
        if not b or a[0] != b[0]:
            continue
        common = set(a) & set(b)
        if len(common) >= 2 or (len(a) == 1 and len(b) == 1):
            return True
        # Sobrenomes abreviados ("ANA P SOUZA" × "Ana Paula Souza")
        if len(a) >= 2 and all(any(x.startswith(y) for x in b) for y in a):
            return True
    return False


def parse_party(raw: str) -> dict:
    """Pessoa, banco, agência e conta de uma transferência, quando o texto traz essas informações."""
    nn = _nn(raw)
    out = {"dir": "out" if re.search(RE_OUT, nn) else "in" if re.search(RE_IN, nn) else None,
           "nome": None, "banco": None, "cod": None, "ag": None, "cc": None}
    parts = [p.strip() for p in re.split(r"\s+[-—]\s+", raw) if p.strip()]
    if len(parts) >= 2 and re.match(r"(transfer|pix|ted|doc)", _nn(parts[0])):
        cand = parts[1]
        if not re.search(r"\d{3}|•|\*\*\*", cand):
            out["nome"] = cand
    if not out["nome"]:
        m = re.search(r"pix\s*[-—]?\s*(?:enviado|recebido)\s+\d{2}/\d{2}(?:\s+\d{2}:\d{2})?\s+(.+)$", raw, re.I)
        if m:
            out["nome"] = m.group(1).strip()
    if not out["nome"]:
        m = re.search(r"(?:pix|ted|doc|transfer\w*)\s+(?:enviad[oa]\s+|recebid[oa]\s+)?(?:para|de)\s+([A-Za-zÀ-ÿ][A-Za-zÀ-ÿ .']{2,60})", raw, re.I)
        if m:
            out["nome"] = m.group(1).strip()
    if out["nome"]:
        out["nome"] = _title(re.sub(r"\s+", " ", re.sub(r"[\d•*.\-/]+$", "", out["nome"])).strip()) or None
    m = re.search(r"([A-Za-zÀ-ÿ][^()\-—]*?)\s*\((\d{3,4})\)\s*Ag[êe]ncia:?\s*(\d+)\s*Conta:?\s*([\dXx][\dXx.\-]*)", raw)
    if m:
        out["banco"] = m.group(1).strip()
        out["cod"] = m.group(2)[-3:]
        out["ag"] = m.group(3)
        out["cc"] = re.sub(r"\D", "", m.group(4))
    elif re.search(r"\(\d{3,4}\)", raw):
        m = re.search(r"([A-Za-zÀ-ÿ][^()\-—]*?)\s*\((\d{3,4})\)", raw)
        out["banco"], out["cod"] = m.group(1).strip(), m.group(2)[-3:]
    return out


def friendly(raw: str, party: dict) -> str:
    s = clean_description(raw)
    if party.get("nome") and party.get("dir"):
        via = "Pix" if "pix" in _nn(raw) else "Transferência"
        return f"{via} {'enviado' if via == 'Pix' else 'enviada'} · {party['nome']}" if party["dir"] == "out" else \
            f"{via} {'recebido' if via == 'Pix' else 'recebida'} · {party['nome']}"
    s = re.sub(r"^(compra no d[eé]bito( via nupay)?|compra com cart[aã]o|compra no cr[eé]dito|pagamento de boleto efetuado|"
               r"d[eé]bito em conta|d[eé]bito autom[aá]tico)\s*[-—:]?\s*", "", s, flags=re.I)
    s = re.sub(r"^\d{2}/\d{2}(\s+\d{2}:\d{2})?\s+", "", s)
    return s.strip() or clean_description(raw)


def detect_installment(raw: str, card: bool) -> tuple[int, int, str] | None:
    m = re.search(r"(?:\s*[-—]\s*)?\b(?:parcela|parc\.?)\s*(\d{1,2})\s*(?:/|de)\s*(\d{1,2})\b", raw, re.I)
    if not m and card:
        m = re.search(r"\s(\d{1,2})/(\d{1,2})\s*$", raw)
    if not m:
        return None
    n, total = int(m.group(1)), int(m.group(2))
    if not (1 <= n <= total <= 60 and total >= 2):
        return None
    base = (raw[: m.start()] + raw[m.end():]).strip(" -—")
    return n, total, clean_description(base)


def guess_mapping(headers: list[str], rows: list[list[str]] | None = None) -> dict:
    """Colunas prováveis de data, descrição, valor e identificador: pelo cabeçalho e, se faltar, pelo conteúdo."""
    h = [_nn(x) for x in headers]
    sample = (rows or [])[:20]

    def find(*keys: str) -> int:
        for i, x in enumerate(h):
            if any(re.search(rf"\b{k}", x) for k in keys):
                return i
        return -1

    def share(i: int, test) -> float:
        vals = [r[i] for r in sample if i < len(r) and str(r[i]).strip()]
        return sum(1 for v in vals if test(v)) / len(vals) if vals else 0.0

    def is_date(v: str) -> bool:
        try:
            parse_date_flex(v)
            return True
        except StatementParseError:
            return False

    def is_num(v: str) -> bool:
        return bool(re.fullmatch(r"[-+(]?\s*(r\$|us\$)?\s*[\d.,]+\)?\s*[dc]?", v.strip().lower())) and bool(re.search(r"\d", v))

    m = {"d": find("data", "date", "quando", "dia"), "desc": find("hist", "desc", "memo", "lanc", "title", "estabelec", "o que", "detalhe", "nome"),
         "v": find("valor", "amount", "value", "quantia", "quanto", "montante", "total"), "ext": find("ident", "fitid", "documento", "id")}
    cols = range(len(headers))
    if m["d"] < 0 and sample:
        m["d"] = max(cols, key=lambda i: share(i, is_date), default=0)
    if m["v"] < 0 and sample:
        m["v"] = max((i for i in cols if i != m["d"]), key=lambda i: share(i, is_num), default=0)
    if m["desc"] < 0 and sample:
        m["desc"] = max((i for i in cols if i not in (m["d"], m["v"])), key=lambda i: share(i, lambda v: bool(re.search(r"[A-Za-zÀ-ÿ]{3}", v))), default=0)
    return {k: (max(0, v) if k != "ext" else v) for k, v in m.items()}


def _num_auto(s: str) -> float:
    t = str(s or "").strip()
    core = re.sub(r"[^\d,.\-]", "", t)
    if re.fullmatch(r"-?\d{1,3}(\.\d{3})+", core):
        return parse_number(t, "BR")
    if "," in core and ("." not in core or core.rfind(",") > core.rfind(".")):
        return parse_number(t, "BR")
    return parse_number(t, "US")


# ---------------------------------------------------------------------------
# Análise
# ---------------------------------------------------------------------------
class Ctx:
    def __init__(self, state: dict, opts: dict, today: date, file_id: str, filename: str, user_id: str):
        cols = state.get("collections", {})
        self.settings = state.get("settings") or {}
        self.accounts: list[dict] = cols.get("accounts", [])
        self.cards: list[dict] = cols.get("cards", [])
        self.cats: list[dict] = cols.get("categories", [])
        self.T: list[dict] = cols.get("transactions", [])
        self.series: list[dict] = cols.get("series", [])
        self.assets: list[dict] = cols.get("assets", [])
        self.cat_ids = {c["id"] for c in self.cats}
        self.opts = opts
        self.today = today
        self.file_id = file_id
        self.filename = filename
        self.user_id = user_id
        self.rejected = set(opts.get("recusadas") or [])
        self.adj: dict = opts.get("ajustes") or {}
        self.props: dict[str, dict] = {}
        self.ext_index = {t.get("ext"): t for t in self.T if t.get("ext") and t.get("st") != "cancelado"}
        for t in self.T:
            if t.get("ext") and t["ext"] not in self.ext_index:
                self.ext_index[t["ext"]] = t
        self.learned = self._learn()

    # ----- entidades existentes ou propostas -----
    def account(self, aid: str | None) -> dict | None:
        if not aid:
            return None
        for a in self.accounts:
            if a["id"] == aid:
                return a
        p = self.props.get("conta:" + aid)
        return p["dados"] if p and p["marcado"] else None

    def card(self, cid: str | None) -> dict | None:
        if not cid:
            return None
        for c in self.cards:
            if c["id"] == cid:
                return c
        p = self.props.get("cartao:" + cid)
        return p["dados"] if p and p["marcado"] else None

    def adj_of(self, pid: str) -> dict:
        return self.adj.get(pid) or {}

    def propose(self, pid: str, tipo: str, titulo: str, detalhe: str, dados: dict, campos: list | None = None, fixo: bool = False) -> dict | None:
        """Registra uma configuração sugerida; devolve os dados, ou None se o usuário a recusou."""
        if pid in self.props:
            p = self.props[pid]
            return p["dados"] if p["marcado"] else None
        marcado = fixo or pid not in self.rejected
        self.props[pid] = {"id": pid, "tipo": tipo, "titulo": titulo, "detalhe": detalhe, "dados": dados,
                           "campos": campos or [], "marcado": marcado, "fixo": fixo, "usos": 0}
        return dados if marcado else None

    def use(self, pid: str | None) -> None:
        if pid and pid in self.props:
            self.props[pid]["usos"] += 1

    def find_account(self, chave: str | None, inst: str | None, exclude: set[str] = frozenset(), cc: str | None = None) -> dict | None:
        pool = [a for a in self.accounts if a.get("st") != "arquivada" and a["id"] not in exclude]
        if chave:
            for a in pool:
                if a.get("orig") == chave:
                    return a
        if cc:
            for a in pool:
                digits = re.sub(r"\D", "", a.get("ident") or "")
                if digits and len(cc) >= 4 and (digits.endswith(cc[-5:]) or cc.endswith(digits[-5:])):
                    return a
        if inst:
            same = [a for a in pool if bank_key(a.get("inst")) == bank_key(inst) and a.get("tipo") != "investimento"]
            if len(same) == 1:
                return same[0]
        return None

    def find_card(self, chave: str | None, inst: str | None, mod: str = "credito", liq: str | None = None) -> dict | None:
        pool = [c for c in self.cards if c.get("mod") == mod and c.get("st") != "inativo"]
        if chave:
            for c in pool:
                if c.get("orig") == chave:
                    return c
        if inst:
            same = [c for c in pool if bank_key(c.get("inst")) == bank_key(inst)]
            if liq:
                pref = [c for c in same if c.get("liq") == liq]
                if pref:
                    return pref[0]
            if same:
                return same[0]
        return None

    # ----- categorias -----
    def _learn(self) -> dict[str, tuple[str, str]]:
        cnt: dict[str, Counter] = defaultdict(Counter)
        for t in self.T:
            cat = t.get("cat") or "semcat"
            if cat in SYSTEM_CATS or cat == "outrasrec" or t.get("tipo") not in ("despesa", "receita"):
                continue
            k = merchant_key(t.get("desc", ""))
            if k:
                cnt[k][(cat, t.get("sub") or "")] += 1
        return {k: c.most_common(1)[0][0] for k, c in cnt.items()}

    def suggest(self, desc: str, raw: str, v: float, bank_cat: str | None) -> tuple[str, str, str]:
        """Categoria sugerida e de onde ela veio."""
        k = merchant_key(desc)
        if k in self.learned and self.learned[k][0] in self.cat_ids:
            cat, sub = self.learned[k]
            return cat, sub, "aprendida de lançamentos anteriores"
        if bank_cat:
            hit = BANK_CATEGORY_MAP.get(_nn(bank_cat))
            if hit and hit[0] in self.cat_ids:
                return hit[0], hit[1], "categoria informada pelo banco"
        text = _nn(desc + " " + raw)
        if v < 0:
            if re.search(RE_FEES, text) and "tarifas" in self.cat_ids:
                return "tarifas", "", "palavra-chave"
            for pattern, cat, sub in CATEGORY_RULES:
                if re.search(pattern, text) and cat in self.cat_ids:
                    return cat, sub, "palavra-chave"
            return "semcat", "", ""
        if re.search(RE_SALARY, text) and "salario" in self.cat_ids:
            return "salario", "", "palavra-chave"
        return ("outrasrec" if "outrasrec" in self.cat_ids else "semcat"), "", ""


def _row_id(file_id: str, ext: str, pos: int) -> str:
    return "tx-" + _h(file_id, ext, pos)[:14]


def _parse_rows(raw: bytes, filename: str, preset: str | None, mapping: dict | None, user_id: str, target_id: str) -> list[dict]:
    rows: list[dict] = []
    if preset:
        parser = get_parser(preset, filename, raw)
        for i, it in enumerate(parser.parse(raw, user_id=user_id, account_id=target_id, filename=filename), start=1):
            rows.append({"pos": i, "d": it.occurred_at.isoformat(), "banco": it.raw_description, "v": round(it.amount, 2),
                         "ext": it.external_id, "cat_banco": it.raw_category, "erro": None})
        return rows
    headers, data = read_csv_rows(decode_bytes(raw))
    mp = {k: int(v) for k, v in (mapping or {}).items() if k in ("d", "desc", "v", "ext") and v is not None and str(v).lstrip("-").isdigit()}
    inv = bool((mapping or {}).get("inverter"))
    counter = OccurrenceCounter()
    for i, r in enumerate(data, start=1):
        get = lambda k: (r[mp[k]] if 0 <= mp.get(k, -1) < len(r) else "")  # noqa: E731
        raw_d, raw_desc, raw_v, ext = get("d"), get("desc").strip(), get("v"), get("ext").strip()
        row = {"pos": i, "d": None, "banco": raw_desc or "", "v": None, "ext": ext, "cat_banco": None, "erro": None,
               "raw_d": raw_d, "raw_v": raw_v}
        try:
            row["d"] = parse_date_flex(raw_d).isoformat()
        except StatementParseError:
            row["erro"] = "Data inválida"
        if not row["erro"]:
            try:
                v = _num_auto(raw_v)
                if not re.search(r"\d", raw_v or ""):
                    raise StatementParseError("vazio")
                row["v"] = round(-v if inv else v, 2)
            except StatementParseError:
                row["erro"] = "Valor inválido"
        if not row["erro"] and not raw_desc:
            row["erro"] = "Sem descrição"
        if not row["erro"] and not ext:
            row["ext"] = counter.external_id(user_id, target_id, _d(row["d"]), row["v"], raw_desc)
        rows.append(row)
    return rows


def analyze(state: dict, raw: bytes, filename: str, file_id: str, user_id: str, opts: dict | None, today: date) -> dict:
    opts = dict(opts or {})
    ctx = Ctx(state, opts, today, file_id, filename, user_id)
    preset = detect_preset(raw, filename)
    origin = detect_origin(raw, filename, preset)
    mapping = opts.get("map")
    base = {"formato": preset or "csv", "rotulo": PARSER_LABELS.get(preset or "dynamic_csv"), "origem": origin, "nome_arquivo": filename}

    if preset is None and not mapping:
        headers, data = read_csv_rows(decode_bytes(raw))
        return {**base, "mapeado": False, "cab": headers, "amostra": data[:5], "total": len(data), "sugestao_map": guess_mapping(headers, data)}

    # Formato conhecido: lê o arquivo antes de pedir o destino, para recusar logo um arquivo corrompido
    if preset and not _parse_rows(raw, filename, preset, None, user_id, ""):
        raise StatementParseError("Nenhum lançamento encontrado no arquivo. Verifique se ele não está vazio ou corrompido.")

    # ----- destino: conta ou cartão do extrato -----
    target = _resolve_target(ctx, origin, opts.get("alvo") or "")
    if target is None:
        return {**base, "mapeado": True, "precisa_alvo": True, "linhas": [], "propostas": [], "resumo": {}}
    kind, tid = target

    rows = _parse_rows(raw, filename, preset, mapping, user_id, tid)
    if not rows:
        raise StatementParseError("Nenhum lançamento encontrado no arquivo. Verifique se ele não está vazio ou corrompido.")

    holders = _holders(ctx, rows)
    is_card = kind == "cartao"
    card = ctx.card(tid) if is_card else None
    acc = None if is_card else ctx.account(tid)
    valid = [r for r in rows if not r["erro"]]
    max_d = max((r["d"] for r in valid), default=today.isoformat())

    if is_card and card is not None and card.get("_inferir"):
        _infer_card_days(ctx, card, valid, origin)
    due = _file_due(origin) if is_card and card is not None else None
    ctx.file_due = due
    if due and ("cartao:" + tid) not in ctx.props and (int(card.get("venc") or 0) != due.day or _day_gap(int(card.get("fecha") or 0), _nubank_close(due).day) > 3):
        a = ctx.adj_of("datas:" + tid)
        fecha, venc = int(a.get("fecha") or _nubank_close(due).day), int(a.get("venc") or due.day)
        ok = ctx.propose("datas:" + tid, "datas", f"Corrigir as datas do cartão {card['nome']}",
                         f"O cartão está com fechamento no dia {card.get('fecha')} e vencimento no dia {card.get('venc')}, mas esta fatura "
                         f"vence em {due.strftime('%d/%m/%Y')}. As faturas e os pagamentos passam a ser agrupados pelas datas certas.",
                         {"id": tid, "fecha": fecha, "venc": venc},
                         [{"k": "fecha", "label": "Dia de fechamento", "tipo": "number", "valor": fecha},
                          {"k": "venc", "label": "Dia de vencimento", "tipo": "number", "valor": venc}])
        if ok:
            card["fecha"], card["venc"] = fecha, venc

    for r in rows:
        r["id"] = _row_id(file_id, r.get("ext") or "", r["pos"])
        r["tags"], r["notas"], r["extra"], r["atualiza"], r["cria"] = [], [], {}, [], []
        r["props"] = []
        if r["erro"]:
            r.update(tipo=None, cat=None, sub="", desc=r["banco"] or "—")
            continue
        party = parse_party(r["banco"])
        r["party"] = party
        r["desc"] = friendly(r["banco"], party)
        r["conta"] = None if is_card else tid
        r["cartao"] = tid if is_card else None
        if is_card:
            _classify_card_row(ctx, r, card, valid, max_d)
        else:
            _classify_account_row(ctx, r, acc, holders, valid)

    if due:
        for r in rows:
            if not r["erro"] and r.get("tipo") != "pagamento_fatura":
                r["extra"].setdefault("fat", f"{tid}:{due.isoformat()[:7]}")

    _dedupe(ctx, rows, kind, tid)
    _refunds(ctx, rows, kind, tid)
    _installments_future(ctx, rows)
    _pair_transfers(ctx, rows)
    _recurrences(ctx, rows, kind, tid)
    _investments(ctx, rows, tid)
    _balance(ctx, rows, origin, tid if not is_card else "")

    for r in rows:
        if r.get("acao") == "criar":
            for pid in r["props"]:
                ctx.use(pid)
        if not r["erro"] and r["d"] > today.isoformat():
            r["futuro"] = True
    props = [p for p in ctx.props.values() if p["fixo"] or p["usos"] or p["tipo"] in ("ajuste", "parcelas", "serie", "ativo", "datas")]
    order = {"conta": 0, "cartao": 1, "datas": 1, "categoria": 2, "ativo": 3, "serie": 4, "parcelas": 5, "ajuste": 6}
    props.sort(key=lambda p: (order.get(p["tipo"], 9), p["titulo"]))

    cnt = Counter(r.get("situacao") for r in rows)
    return {
        **base, "mapeado": True, "precisa_alvo": False,
        "alvo": {"tipo": kind, "id": tid, "novo": not any(x["id"] == tid for x in (ctx.cards if is_card else ctx.accounts))},
        "titular": {"nomes": holders, "inferido": bool(opts.get("titular") is None and not _settings_holders(ctx) and holders),
                    "candidatos": _holder_candidates(rows)},
        "linhas": [_public_row(r) for r in rows],
        "propostas": [_public_prop(p) for p in props],
        "resumo": {"lidos": len(rows), "novos": cnt["novo"], "duplicados": cnt["duplicado"], "revisar": cnt["revisar"],
                   "invalidos": cnt["inválido"], "previstos": cnt["previsto"],
                   "periodo": [min((r["d"] for r in valid), default=None), max((r["d"] for r in valid), default=None)]},
        "_rows": rows, "_props": props,
    }


def _public_row(r: dict) -> dict:
    keys = ("pos", "id", "d", "dc", "desc", "banco", "v", "ext", "tipo", "cat", "sub", "conta", "cartao", "situacao", "acao",
            "motivo", "tags", "notas", "match", "erro", "raw_d", "raw_v", "futuro", "explic")
    return {k: r.get(k) for k in keys if k in r}


def _public_prop(p: dict) -> dict:
    out = {k: p[k] for k in ("id", "tipo", "titulo", "detalhe", "campos", "marcado", "fixo")}
    out["nome"] = (p.get("dados") or {}).get("nome") if isinstance(p.get("dados"), dict) else None
    return out


# ----- titular -----
def _settings_holders(ctx: Ctx) -> list[str]:
    names = [n for n in (ctx.settings.get("titulares") or []) if n]
    nome = (ctx.settings.get("nome") or "").strip()
    if nome and nome.lower() not in ("você", "voce") and nome not in names:
        names.append(nome)
    return names


def _holder_candidates(rows: list[dict]) -> list[str]:
    c = Counter(r["party"]["nome"] for r in rows if r.get("party") and r["party"].get("nome"))
    return [n for n, _ in c.most_common(8)]


def _holders(ctx: Ctx, rows: list[dict]) -> list[str]:
    given = ctx.opts.get("titular")
    if given is not None:
        return [n.strip() for n in str(given).split(";") if n.strip()]
    names = _settings_holders(ctx)
    if names:
        return names
    # Sem nome cadastrado: quem aparece mandando e recebendo transferências é, quase sempre, o próprio titular
    out, inn = Counter(), Counter()
    for r in rows:
        if r.get("erro"):
            continue
        p = parse_party(r["banco"])
        if p["nome"] and p["dir"] == "out":
            out[_nn(p["nome"])] += 1
        elif p["nome"] and p["dir"] == "in":
            inn[_nn(p["nome"])] += 1
    both = [n for n in out if n in inn]
    if len(both) == 1:
        orig = next(parse_party(r["banco"])["nome"] for r in rows if not r.get("erro") and _nn(parse_party(r["banco"])["nome"] or "") == both[0])
        return [orig]
    return []


# ----- destino -----
def _resolve_target(ctx: Ctx, origin: dict, alvo: str) -> tuple[str, str] | None:
    if alvo.startswith("c:"):
        return ("cartao", alvo[2:]) if any(c["id"] == alvo[2:] for c in ctx.cards) else None
    if alvo and alvo != "nova":
        return ("conta", alvo) if any(a["id"] == alvo for a in ctx.accounts) else None
    if alvo == "nova" or origin.get("tipo") == "conta":
        if alvo != "nova":
            found = ctx.find_account(origin.get("chave"), origin.get("inst"))
            if found:
                return "conta", found["id"]
        chave = origin.get("chave") if alvo != "nova" else f"manual:{ctx.file_id}"
        inst = origin.get("inst") or "Banco"
        aid = "acc-" + _h(chave)[:8]
        a = ctx.adj_of("conta:" + aid)
        nome = (a.get("nome") or (f"Conta {inst}" if origin.get("inst") else re.sub(r"\.[^.]+$", "", ctx.filename)[:60])).strip()
        dados = {"id": aid, "nome": nome, "inst": (a.get("inst") or inst).strip(), "tipo": a.get("tipo") or ("pagamento" if inst in PAYMENT_ACCOUNT_BANKS else "corrente"),
                 "m": "BRL", "si": 0, "ref": ctx.today.isoformat(), "st": "ativa", "ident": origin.get("ident") or "", "ajustes": [], "orig": chave}
        ctx.propose("conta:" + aid, "conta", f"Nova conta: {nome}", (f"Conta identificada no arquivo ({inst}{' · ' + origin['ident'] if origin.get('ident') else ''})." if origin.get("inst") else "Conta nova para os lançamentos deste arquivo; ajuste o nome se quiser."),
                    dados, [{"k": "nome", "label": "Nome", "tipo": "text", "valor": nome},
                            {"k": "saldo_atual", "label": "Saldo atual (opcional)", "tipo": "number", "valor": a.get("saldo_atual", "")}], fixo=True)
        return "conta", aid
    if origin.get("tipo") == "cartao":
        found = ctx.find_card(origin.get("chave"), origin.get("inst"))
        if found:
            return "cartao", found["id"]
        inst = origin.get("inst") or "Banco"
        chave = origin.get("chave") or f"{bank_key(inst)}:cartao"
        cid = "card-" + _h(chave)[:8]
        _propose_card(ctx, cid, chave, inst, "credito", liq=None, fixo=True, origin=origin,
                      motivo=f"Fatura de cartão de crédito identificada no arquivo ({inst}).")
        return "cartao", cid
    return None


def _propose_card(ctx: Ctx, cid: str, chave: str, inst: str, mod: str, liq: str | None, fixo: bool = False,
                  origin: dict | None = None, motivo: str = "", venc_dia: int | None = None) -> dict | None:
    pid = "cartao:" + cid
    if pid in ctx.props:
        p = ctx.props[pid]
        return p["dados"] if p["marcado"] else None
    a = ctx.adj_of(pid)
    if liq is None:
        liq_acc = ctx.find_account(f"{bank_key(inst)}:conta", inst) or next(
            (p["dados"] for p in ctx.props.values() if p["tipo"] == "conta" and p["marcado"] and bank_key(p["dados"]["inst"]) == bank_key(inst)), None)
        liq = liq_acc["id"] if liq_acc else ""
    nome = (a.get("nome") or (f"{inst} {'Débito' if mod == 'debito' else 'Crédito'}")).strip()
    fim = str(a.get("fim") or (origin or {}).get("fim") or "0000")
    fim = fim if re.fullmatch(r"\d{4}", fim) else "0000"
    dados = {"id": cid, "nome": nome, "band": a.get("band", ""), "inst": inst, "mod": mod, "fim": fim, "val": "", "liq": a.get("liq", liq),
             "lim": float(a.get("lim") or 0), "st": "ativo", "alerta": 80, "teto": 0, "cor": "#6b4f8a" if bank_key(inst) == "nubank" else "#1d2a30",
             "orig": chave}
    campos = [{"k": "nome", "label": "Nome", "tipo": "text", "valor": nome},
              {"k": "fim", "label": "4 últimos dígitos", "tipo": "text", "valor": "" if fim == "0000" else fim}]
    if mod == "credito":
        venc = int(a.get("venc") or venc_dia or 10)
        fecha = int(a.get("fecha") or ((venc - 7 - 1) % 31) + 1)
        dados.update(fecha=fecha, venc=venc, _inferir=not (a.get("venc") or a.get("fecha") or venc_dia))
        campos += [{"k": "fecha", "label": "Dia de fechamento", "tipo": "number", "valor": fecha},
                   {"k": "venc", "label": "Dia de vencimento", "tipo": "number", "valor": venc},
                   {"k": "lim", "label": "Limite (opcional)", "tipo": "number", "valor": a.get("lim", "")}]
    campos.append({"k": "liq", "label": "Conta que paga" if mod == "credito" else "Conta do cartão", "tipo": "conta", "valor": dados["liq"]})
    titulo = f"Novo cartão: {nome}"
    return ctx.propose(pid, "cartao", titulo, motivo, dados, campos, fixo=fixo)


def _infer_card_days(ctx: Ctx, card: dict, rows: list[dict], origin: dict) -> None:
    """Fechamento e vencimento estimados a partir do arquivo da fatura."""
    a = ctx.adj_of("cartao:" + card["id"])
    if a.get("fecha") or a.get("venc"):
        return
    due = _file_due(origin)
    if due:
        card["fecha"], card["venc"] = _nubank_close(due).day, due.day
        for f in ctx.props["cartao:" + card["id"]]["campos"]:
            if f["k"] in ("fecha", "venc"):
                f["valor"] = card[f["k"]]
        ctx.props["cartao:" + card["id"]]["detalhe"] += (f" Vence no dia {due.day} (data do nome do arquivo); compras até o dia {card['fecha']} "
                                                         f"entram na fatura do mês.")
        return
    dates = sorted(r["d"] for r in rows if r["v"] is not None and r["v"] < 0 and not detect_installment(r["banco"], True))
    if not dates:
        return
    last = _d(dates[-1])
    venc = None
    if origin.get("data_arquivo"):
        fd = _d(origin["data_arquivo"])
        if timedelta(0) <= fd - last <= timedelta(days=20):
            venc = fd.day
    fecha = (last + timedelta(days=1)).day
    if venc is None:
        venc = (last + timedelta(days=8)).day
    card["fecha"], card["venc"] = fecha, venc
    for f in ctx.props["cartao:" + card["id"]]["campos"]:
        if f["k"] == "fecha":
            f["valor"] = fecha
        if f["k"] == "venc":
            f["valor"] = venc
    ctx.props["cartao:" + card["id"]]["detalhe"] += " Fechamento e vencimento estimados pelas datas da fatura: confira."


def _file_due(origin: dict) -> date | None:
    """Vencimento da fatura quando o arquivo o informa: o CSV do Nubank se chama Nubank_<vencimento>.csv."""
    if origin.get("tipo") == "cartao" and origin.get("data_arquivo") and bank_key(origin.get("inst")) == "nubank":
        return _d(origin["data_arquivo"])
    return None


def _day_gap(a: int, b: int) -> int:
    """Distância entre dois dias do mês, contando a virada (dia 30 e dia 1 ficam a 1 dia)."""
    d = abs(a - b) % 31
    return min(d, 31 - d)


def _nubank_close(due: date) -> date:
    """Último dia de compras que entra na fatura: o Nubank fecha 7 dias antes do vencimento, e a compra feita no dia
    do fechamento já vai para a fatura seguinte."""
    return due - timedelta(days=8)


def paid_invoice(card: dict, d: str) -> str:
    """Fatura quitada por um pagamento feito na data d: a de vencimento mais próximo."""
    day = _d(d)
    venc = int(card.get("venc") or 10)
    best = None
    for k in (-1, 0, 1):
        base = add_months(date(day.year, day.month, 1), k)
        due = date(base.year, base.month, min(venc, calendar.monthrange(base.year, base.month)[1]))
        diff = abs((due - day).days)
        if best is None or diff < best[0]:
            best = (diff, base.isoformat()[:7])
    return best[1]


# ----- classificação: fatura de cartão -----
def _classify_card_row(ctx: Ctx, r: dict, card: dict | None, rows: list[dict], max_d: str) -> None:
    nn = _nn(r["banco"])
    r["props"].append("cartao:" + r["cartao"])
    if r["v"] > 0 and re.search(RE_CARD_PAY_IN, nn):
        liq = card.get("liq") if card else ""
        r.update(tipo="pagamento_fatura", cat="fatura", sub="", desc=f"Pagamento fatura {card['nome'] if card else ''}".strip())
        r["v_conta"] = -r["v"]
        r["tags"].append("pagamento de fatura")
        if card:
            r["extra"]["fat"] = f"{card['id']}:{paid_invoice(card, r['d'])}"
        if liq and ctx.account(liq):
            r["conta"] = liq
            r["explic"] = f"Pagamento da fatura: debita {ctx.account(liq)['nome']} e quita a fatura de {r['extra'].get('fat', ':')[-7:]}."
        else:
            r["explic"] = ("Quita a fatura. A conta que pagou fica em branco e é preenchida quando você importar o extrato "
                           "dessa conta (ou indique em \"Conta que paga\" no cartão).")
        return
    inst = detect_installment(r["banco"], True)
    if inst:
        _installment(ctx, r, inst, rows, max_d, card)
        return
    if r["v"] > 0:
        r.update(tipo="estorno")
        cat, sub, _ = ctx.suggest(r["desc"], r["banco"], -1, r.get("cat_banco"))
        r.update(cat=cat, sub=sub)
        r["tags"].append("estorno")
        r["quer_original"] = True
        return
    _expense(ctx, r)


def _installment(ctx: Ctx, r: dict, inst: tuple, rows: list[dict], max_d: str, card: dict | None) -> None:
    n, total, base = inst
    d = _d(r["d"])
    plain = [x["d"] for x in rows if x["v"] is not None and not detect_installment(x["banco"], True)]
    period_start = _d(min(plain)) if plain else _d(max_d) - timedelta(days=31)
    # O Nubank lança cada parcela na data de início do ciclo da fatura; outros bancos repetem a data da compra
    if r["cartao"] and not getattr(ctx, "file_due", None) and d < period_start - timedelta(days=3) and n > 1:
        dc = d  # o banco informou a data da compra: a parcela n cai n-1 meses depois
        d = add_months(dc, n - 1)
    else:
        dc = add_months(d, -(n - 1))
    src = r["cartao"] or r["conta"]
    r["desc"] = friendly(base, {})
    fam = _installment_family(ctx, src, r["desc"], n, total, r["v"], dc)
    if fam:
        pai, dc = fam["pai"], _d(fam.get("dc") or dc.isoformat())
    else:
        pai = "P-" + _h(src, merchant_key(base) or _nn(base), total, f"{abs(r['v']):.2f}", dc.isoformat()[:7])[:10]
    r["d"], r["dc"] = d.isoformat(), dc.isoformat()
    r["extra"].update(parc=f"{n}/{total}", pai=pai)
    r["parcela"] = (n, total, pai)
    if r["v"] < 0:
        _expense(ctx, r)
    else:
        r.update(tipo="estorno", cat="semcat", sub="")
    r["tags"].append(f"parcela {n}/{total}")
    r["explic"] = f"Compra parcelada em {total}x feita em {dc.strftime('%d/%m/%Y')}; esta é a parcela {n}."


def _installment_family(ctx: Ctx, src: str, desc: str, n: int, total: int, v: float, first: date) -> dict | None:
    """Compra parcelada já registrada a que esta parcela pertence: mesmo cartão ou conta, mesmo estabelecimento,
    mesmo número de parcelas, valor igual (o banco às vezes ajusta centavos) e primeira parcela em datas próximas."""
    mk = merchant_key(desc) or _nn(desc)
    best = None
    for t in ctx.T:
        if not t.get("pai") or not t.get("parc") or (t.get("cartao") or t.get("conta")) != src or t.get("st") == "cancelado":
            continue
        try:
            k, tot = (int(x) for x in t["parc"].split("/"))
        except ValueError:
            continue
        if tot != total or abs(abs(t.get("v") or 0) - abs(v)) > max(0.10, abs(v) * 0.01):
            continue
        if (merchant_key(t.get("desc") or "") or _nn(t.get("desc") or "")) != mk:
            continue
        diff = abs((add_months(_d(t["d"]), -(k - 1)) - first).days)
        if diff <= 20 and (best is None or diff < best[0]):
            best = (diff, t)
    return best[1] if best else None


def _expense(ctx: Ctx, r: dict) -> None:
    text = _nn(r["desc"] + " " + r["banco"])
    for pattern, nome, sub in SUBSCRIPTIONS:
        if re.search(pattern, text):
            pid = "categoria:assinaturas"
            if "assinaturas" in ctx.cat_ids:
                cat = "assinaturas"
            else:
                ok = ctx.propose(pid, "categoria", "Criar a categoria Assinaturas e apps",
                                 "Separa streaming, música, apps e nuvem dos demais gastos de lazer.", dict(SUBS_CAT))
                cat = "assinaturas" if ok else ("lazer" if "lazer" in ctx.cat_ids else "semcat")
                r["props"].append(pid)
            r.update(tipo="despesa", cat=cat, sub=sub if cat == "assinaturas" else "Streaming" if cat == "lazer" else "")
            r["assinatura"] = nome
            r["tags"].append("assinatura")
            return
    cat, sub, fonte = ctx.suggest(r["desc"], r["banco"], r["v"], r.get("cat_banco"))
    r.update(tipo="despesa", cat=cat, sub=sub)
    if fonte == "aprendida de lançamentos anteriores":
        r["notas"].append("Categoria aprendida de lançamentos anteriores")


# ----- classificação: extrato de conta -----
def _classify_account_row(ctx: Ctx, r: dict, acc: dict | None, holders: list[str], rows: list[dict]) -> None:
    nn = _nn(r["banco"])
    party = r["party"]
    r["props"].append("conta:" + r["conta"])
    inst = (acc or {}).get("inst") or ""

    # 1. Pagamento de fatura de cartão
    if r["v"] < 0 and re.search(RE_CARD_PAY_OUT, nn) and not re.search(r"\bpagamento recebido\b", nn):
        card_inst = bank_from_text(r["banco"]) or inst
        card = ctx.find_card(f"{bank_key(card_inst)}:cartao", card_inst, liq=r["conta"])
        pid = None
        if not card:
            chave = f"{bank_key(card_inst)}:cartao"
            cid = "card-" + _h(chave)[:8]
            pays = [x for x in rows if x["v"] is not None and x["v"] < 0 and re.search(RE_CARD_PAY_OUT, _nn(x["banco"]))]
            venc = Counter(_d(x["d"]).day for x in pays).most_common(1)[0][0]
            card = _propose_card(ctx, cid, chave, card_inst or "Cartão", "credito", liq=r["conta"], venc_dia=venc,
                                 motivo=f"O extrato tem pagamento de fatura de cartão {card_inst}. Vencimento estimado pelo dia do pagamento.")
            pid = "cartao:" + cid
        if pid:
            r["props"].append(pid)
        if card:
            k = paid_invoice(card, r["d"])
            r.update(tipo="pagamento_fatura", cat="fatura", sub="", cartao=card["id"], desc=f"Pagamento fatura {card['nome']}")
            r["extra"]["fat"] = f"{card['id']}:{k}"
            r["tags"].append("pagamento de fatura")
            r["explic"] = f"Quita a fatura de {k[5:]}/{k[:4]} do cartão {card['nome']}; não conta como despesa (as compras já contam)."
        else:
            r.update(tipo="transferencia", cat="fatura", sub="")
            r["notas"].append("Pagamento de fatura sem cartão cadastrado: não conta como despesa.")
        return

    # 2. Investimentos: aplicações, resgates, caixinhas, corretoras e rendimentos
    if _classify_investment(ctx, r, nn, party, inst):
        return

    # 3. Transferências
    if party["dir"] or re.search(RE_SAME, nn):
        own = bool(re.search(RE_SAME, nn)) or (party["nome"] and same_person(party["nome"], holders))
        if own:
            _own_transfer(ctx, r, party)
            return
        if r["v"] > 0:
            if re.search(RE_SALARY, nn):
                r.update(tipo="receita", cat="salario" if "salario" in ctx.cat_ids else "outrasrec", sub="")
            elif re.search(RE_REFUND, nn):
                r.update(tipo="estorno", cat="semcat", sub="")
                r["quer_original"] = True
                r["tags"].append("estorno")
            else:
                cat, sub, _ = ctx.suggest(r["desc"], r["banco"], r["v"], None)
                r.update(tipo="receita", cat=cat, sub=sub)
                r["quer_reembolso"] = True
        else:
            _expense(ctx, r)
        if re.search(RE_SCHEDULED, nn):
            r["agendado"] = True
        return

    # 4. Estornos e devoluções
    if r["v"] > 0 and re.search(RE_REFUND, nn):
        r.update(tipo="estorno", cat="semcat", sub="")
        r["quer_original"] = True
        r["tags"].append("estorno")
        return

    # 5. Compras no débito (cartão de débito ligado à conta)
    if r["v"] < 0 and re.search(RE_DEBIT, nn):
        chave = f"{bank_key(inst)}:debito:{r['conta']}"
        cid = "card-" + _h(chave)[:8]
        card = ctx.find_card(None, inst, mod="debito", liq=r["conta"])
        if card and card.get("liq") != r["conta"]:
            card = None
        if not card:
            card = _propose_card(ctx, cid, chave, inst or "Banco", "debito", liq=r["conta"],
                                 motivo="O extrato tem compras no débito. O cartão de débito fica ligado a esta conta.")
            r["props"].append("cartao:" + cid)
        if card:
            r["cartao"] = card["id"]
            r["tags"].append("débito")

    inst_parc = detect_installment(r["banco"], False)
    if inst_parc and r["v"] < 0:
        _installment(ctx, r, inst_parc, rows, max(x["d"] for x in rows if x["d"]), None)
    elif r["v"] < 0:
        _expense(ctx, r)
    else:
        cat, sub, _ = ctx.suggest(r["desc"], r["banco"], r["v"], r.get("cat_banco"))
        r.update(tipo="receita", cat=cat, sub=sub)
    if re.search(RE_SCHEDULED, nn):
        r["agendado"] = True


def _own_transfer(ctx: Ctx, r: dict, party: dict) -> None:
    r.update(tipo="transferencia", cat="transf", sub="")
    r["tags"].append("mesma titularidade")
    other = None
    inst = BANK_CODES.get(party.get("cod") or "") or (bank_from_text(party["banco"]) if party.get("banco") else None)
    if party.get("cc") or inst:
        other = ctx.find_account(f"banco:{party.get('cod')}:{party.get('cc')}" if party.get("cc") else None, inst,
                                 exclude={r["conta"]}, cc=party.get("cc"))
        if not other and party.get("cc") and inst:
            chave = f"banco:{party.get('cod')}:{party['cc']}"
            aid = "acc-" + _h(chave)[:8]
            a = ctx.adj_of("conta:" + aid)
            nome = (a.get("nome") or f"Conta {inst}").strip()
            dados = {"id": aid, "nome": nome, "inst": inst, "tipo": "pagamento" if inst in PAYMENT_ACCOUNT_BANKS else "corrente", "m": "BRL",
                     "si": 0, "ref": ctx.today.isoformat(), "st": "ativa", "ident": f"Ag. {party.get('ag') or '—'} · Conta ••••{party['cc'][-4:]}",
                     "ajustes": [], "orig": chave}
            other = ctx.propose("conta:" + aid, "conta", f"Nova conta: {nome}",
                                f"Você transferiu para uma conta sua no {inst} (Ag. {party.get('ag')}, conta ••••{party['cc'][-4:]}). O outro lado da transferência é registrado nela.",
                                dados, [{"k": "nome", "label": "Nome", "tipo": "text", "valor": nome},
                                        {"k": "saldo_atual", "label": "Saldo atual (opcional)", "tipo": "number", "valor": a.get("saldo_atual", "")}])
            r["props"].append("conta:" + aid)
    if other:
        r["outra_conta"] = other["id"]
        r["explic"] = f"Transferência entre contas suas: {'sai daqui e entra' if r['v'] < 0 else 'entra aqui e sai'} em {other['nome']}. Não conta como receita nem despesa."
    else:
        r["explic"] = "Transferência entre contas suas. Não conta como receita nem despesa."


def _classify_investment(ctx: Ctx, r: dict, nn: str, party: dict, inst: str) -> bool:
    product = next(((p, c) for pattern, p, c in INV_PRODUCTS if re.search(pattern, nn)), None)
    broker = None
    target_txt = _nn((party.get("nome") or "") + " " + (party.get("banco") or "")) if party.get("dir") else nn
    for pattern, name in BROKERS:
        if re.search(pattern, target_txt):
            broker = name
            break
    rend = re.search(RE_REND, nn)
    if rend and r["v"] > 0:
        r.update(tipo="receita", cat="rend" if "rend" in ctx.cat_ids else "outrasrec", sub="Juros" if not product else ("Poupança" if product[0] == "Poupança" else "Juros"))
        r["tags"].append("rendimento")
        if product:
            r["investimento"] = {"produto": product[0], "classe": product[1], "inst": inst, "mov": "rendimento"}
        return True
    if broker and party.get("dir"):
        mov = "aporte" if r["v"] < 0 else "resgate"
        r["investimento"] = {"produto": "Corretora", "classe": "Corretora", "inst": broker, "mov": mov}
    elif product and (re.search(RE_APL, nn) or re.search(RE_RESG, nn) or product[0] in ("Caixinha", "RDB", "CDB", "LCI", "LCA", "Aplicação automática", "Poupança", "Tesouro Direto")):
        mov = "resgate" if (re.search(RE_RESG, nn) or (r["v"] > 0 and not re.search(RE_APL, nn))) else "aporte"
        r["investimento"] = {"produto": product[0], "classe": product[1], "inst": inst, "mov": mov}
    elif re.search(r"\b(aplicacao|resgate)\b", nn) and not party.get("dir"):
        mov = "resgate" if re.search(RE_RESG, nn) else "aporte"
        r["investimento"] = {"produto": "Aplicações", "classe": "Renda fixa", "inst": inst, "mov": mov}
    else:
        return False
    inv = r["investimento"]
    r.update(tipo="aporte" if inv["mov"] == "aporte" else "resgate", cat="invest", sub="")
    r["tags"].append("investimento")
    where = inv["produto"] + ("" if inv["produto"] == "Corretora" else " " + (inv["inst"] or "")) if inv["produto"] != "Corretora" else f"corretora {inv['inst']}"
    r["explic"] = (f"{'Aplicação em' if inv['mov'] == 'aporte' else 'Resgate de'} {where.strip()}: o dinheiro "
                   f"{'sai da conta e vai para os investimentos' if inv['mov'] == 'aporte' else 'volta dos investimentos para a conta'}. Não conta como despesa nem receita.")
    return True


# ----- duplicados -----
def _dedupe(ctx: Ctx, rows: list[dict], kind: str, tid: str) -> None:
    seen_ext: set[str] = set()
    for r in rows:
        if r["erro"]:
            r.update(situacao="inválido", acao="ignorar", motivo=r["erro"])
            continue
        ext = r.get("ext")
        if ext and ext in ctx.ext_index:
            t = ctx.ext_index[ext]
            r.update(situacao="duplicado", acao="ignorar", match=t["id"], motivo="Já importado (mesmo identificador do banco)")
            continue
        if ext and ext in seen_ext:
            r.update(situacao="duplicado", acao="ignorar", motivo="Repetido no próprio arquivo")
            continue
        if ext:
            seen_ext.add(ext)
        same_file = next((t for t in ctx.T if t.get("arq") == ctx.filename and t.get("pos") == r["pos"] and abs((t.get("v") or 0) - r["v"]) < 0.005), None)
        if same_file:
            r.update(situacao="duplicado", acao="ignorar", match=same_file["id"], motivo="Mesmo arquivo e posição já importados")
            continue
        if r.get("parcela"):
            n, total, pai = r["parcela"]
            ex = next((t for t in ctx.T if t.get("pai") == pai and t.get("parc") == f"{n}/{total}"), None)
            if ex and ex.get("st") == "previsto":
                r.update(situacao="previsto", acao="conciliar", match=ex["id"], motivo="Parcela que já estava prevista: será confirmada")
                continue
            if ex:
                r.update(situacao="duplicado", acao="ignorar", match=ex["id"], motivo="Parcela já registrada")
                continue
        if r.get("tipo") == "pagamento_fatura" and r.get("cartao"):
            ex = next((t for t in ctx.T if t.get("tipo") == "pagamento_fatura" and t.get("cartao") == r["cartao"]
                       and abs(abs(t.get("v") or 0) - abs(r["v"])) < 0.005 and abs((_d(t["d"]) - _d(r["d"])).days) <= 5
                       and t.get("st") != "cancelado"), None)
            if ex and not ex.get("conta") and r.get("conta"):
                r.update(situacao="previsto", acao="conciliar", match=ex["id"], conta_pag=r["conta"],
                         motivo="Pagamento que veio da fatura do cartão: passa a debitar esta conta")
                continue
            if ex:
                r.update(situacao="duplicado", acao="ignorar", match=ex["id"],
                         motivo="Pagamento já registrado (veio do extrato da conta ou da fatura do cartão)")
                continue
        if r.get("pular"):
            r.update(situacao="novo", acao="ignorar", motivo=r["pular"])
            continue
        v_src = r.get("v_conta", r["v"])
        src_key = "conta" if r.get("v_conta") is not None or kind == "conta" else "cartao"
        src_id = r["conta"] if src_key == "conta" else r["cartao"]
        cands = [t for t in ctx.T if t.get(src_key) == src_id and not t.get("ext") and t.get("st") != "cancelado"
                 and abs((t.get("v") or 0) - v_src) < 0.005 and abs((_d(t["d"]) - _d(r["d"])).days) <= 2]
        if cands:
            best = max(cands, key=lambda t: (similarity(t.get("desc", ""), r["desc"]), -abs((_d(t["d"]) - _d(r["d"])).days)))
            r.update(situacao="revisar", acao="conciliar", match=best["id"],
                     motivo=f"Parece ser \"{best.get('desc')}\" de {_d(best['d']).strftime('%d/%m')} (mesmo valor, já registrado sem vínculo com o banco)")
            continue
        r.update(situacao="novo", acao="criar", motivo="")


# ----- estornos e reembolsos -----
def _refunds(ctx: Ctx, rows: list[dict], kind: str, tid: str) -> None:
    used: set[str] = set()
    for r in rows:
        if r.get("acao") != "criar":
            continue
        if r.get("quer_original"):
            src_key = "cartao" if kind == "cartao" else "conta"
            src_id = r[src_key]
            d0 = _d(r["d"])
            cands = []
            for t in ctx.T:
                if t.get(src_key) == src_id and t.get("tipo") == "despesa" and not t.get("estornado") and t.get("st") != "cancelado" \
                        and abs((t.get("v") or 0) + r["v"]) < 0.005 and timedelta(0) <= d0 - _d(t["d"]) <= timedelta(days=180) and t["id"] not in used:
                    cands.append((t["id"], t.get("desc", ""), t["d"], t.get("cat"), t.get("sub"), False))
            for x in rows:
                if x is not r and x.get("acao") == "criar" and x.get("tipo") == "despesa" and abs(x["v"] + r["v"]) < 0.005 \
                        and x["d"] <= r["d"] and x["id"] not in used:
                    cands.append((x["id"], x["desc"], x["d"], x.get("cat"), x.get("sub"), True))
            if cands:
                best = max(cands, key=lambda c: (similarity(c[1], r["desc"]), c[2]))
                used.add(best[0])
                r.update(cat=best[3] or r.get("cat"), sub=best[4] or "")
                r["extra"]["pai"] = best[0]
                r["estorna"] = (best[0], best[5])
                r["explic"] = f"Estorno exato de \"{best[1]}\" de {_d(best[2]).strftime('%d/%m/%Y')}: desconta o gasto na mesma categoria."
            else:
                r["explic"] = "Crédito/estorno sem compra correspondente encontrada: reduz os gastos da categoria."
        elif r.get("quer_reembolso") and r["v"] >= 5:
            d0 = _d(r["d"])
            cands = [t for t in ctx.T if t.get("tipo") == "despesa" and t.get("st") != "cancelado" and abs((t.get("v") or 0) + r["v"]) < 0.005
                     and timedelta(0) <= d0 - _d(t["d"]) <= timedelta(days=30)]
            cands += [x for x in rows if x is not r and x.get("acao") == "criar" and x.get("tipo") == "despesa"
                      and abs(x["v"] + r["v"]) < 0.005 and timedelta(0) <= d0 - _d(x["d"]) <= timedelta(days=30)]
            if len(cands) == 1:
                o = cands[0]
                r.update(tipo="estorno", cat=o.get("cat") or "semcat", sub=o.get("sub") or "")
                r["extra"]["pai"] = o["id"]
                r["extra"]["reembolso"] = True
                r["tags"].append("reembolso")
                r["explic"] = f"Reembolso exato de \"{o.get('desc')}\" de {_d(o['d']).strftime('%d/%m/%Y')}: desconta o gasto em vez de contar como receita."


# ----- parcelas futuras -----
def _installments_future(ctx: Ctx, rows: list[dict]) -> None:
    future = []
    for r in rows:
        if r.get("acao") not in ("criar", "conciliar") or not r.get("parcela"):
            continue
        n, total, pai = r["parcela"]
        for k in range(n + 1, total + 1):
            if any(t.get("pai") == pai and t.get("parc") == f"{k}/{total}" for t in ctx.T):
                continue
            future.append((r, k, total, pai))
    if not future:
        return
    groups = len({f[3] for f in future})
    pid = "parcelas:" + ctx.file_id
    ok = ctx.propose(pid, "parcelas", f"Prever {len(future)} parcelas futuras", f"{groups} compra(s) parcelada(s) no arquivo. As próximas parcelas entram como previstas nas faturas seguintes e são confirmadas quando você importar essas faturas.",
                     {"qtd": len(future)})
    if ok:
        for r, k, total, pai in future:
            n = r["parcela"][0]
            fat = r["extra"].get("fat")
            extra = {"fat": f"{fat.split(':')[0]}:{add_months(_d(fat.split(':')[1] + '-01'), k - n).isoformat()[:7]}"} if fat else {}
            r["cria"].append({**extra, "id": "tx-" + _h(pai, k, total)[:14], "d": add_months(_d(r["d"]), k - n).isoformat(), "dc": r.get("dc"),
                              "desc": r["desc"], "tipo": r["tipo"], "v": r["v"], "conta": r.get("conta"), "cartao": r.get("cartao"),
                              "cat": r.get("cat"), "sub": r.get("sub") or "", "st": "previsto", "og": "importacao",
                              "parc": f"{k}/{total}", "pai": pai, "_prop": pid})


# ----- transferências próprias: o outro lado -----
def _pair_transfers(ctx: Ctx, rows: list[dict]) -> None:
    tids = Counter(t.get("tid") for t in ctx.T if t.get("tid"))
    for r in rows:
        if r.get("acao") != "criar" or r.get("tipo") != "transferencia" or r.get("cat") != "transf":
            continue
        d0 = _d(r["d"])
        other = next((t for t in ctx.T if t.get("tipo") == "transferencia" and t.get("conta") and t.get("conta") != r["conta"]
                      and abs((t.get("v") or 0) + r["v"]) < 0.005 and abs((_d(t["d"]) - d0).days) <= 3
                      and (not t.get("tid") or tids[t.get("tid")] == 1)), None)
        tid = (other or {}).get("tid") or "TR-" + _h(r["id"])[:6].upper()
        r["extra"]["tid"] = tid
        if other:
            if not other.get("tid"):
                r["atualiza"].append({"id": other["id"], "set": {"tid": tid}})
            r["explic"] = f"Transferência entre contas suas, ligada ao lançamento de {_d(other['d']).strftime('%d/%m')} na outra conta."
            r.pop("outra_conta", None)
        elif r.get("outra_conta"):
            acc = ctx.account(r["outra_conta"])
            r["cria"].append({"id": "tx-" + _h(r["id"], "par")[:14], "d": r["d"], "desc": r["desc"], "tipo": "transferencia", "v": -r["v"],
                              "m": (acc or {}).get("m", "BRL"), "conta": r["outra_conta"], "cat": "transf", "st": "confirmado", "og": "importacao", "tid": tid})


# ----- recorrências e assinaturas -----
def _recurrences(ctx: Ctx, rows: list[dict], kind: str, tid: str) -> None:
    def src(x: dict) -> tuple[str, str]:
        return ("cartao", x["cartao"]) if x.get("cartao") and kind == "cartao" else ("conta", x.get("conta") or "")

    def has_series(s_key: tuple[str, str], desc: str) -> dict | None:
        text = _nn(desc)
        for s in ctx.series:
            same_src = (s.get("cartao") == s_key[1]) if s_key[0] == "cartao" else (s.get("conta") == s_key[1] and not s.get("cartao"))
            if same_src and s.get("match") and _nn(s["match"]) in text:
                return s
        return None

    groups: dict[tuple, list] = defaultdict(list)
    for t in ctx.T:
        if t.get("st") in ACTIVE and t.get("tipo") == "despesa" and not t.get("parc"):
            sk = ("cartao", t["cartao"]) if t.get("cartao") and kind == "cartao" else ("conta", t.get("conta") or "")
            k = merchant_key(t.get("desc", ""))
            if k:
                groups[(sk, k)].append((t["d"], -(t.get("v") or 0), None))
    for r in rows:
        if r.get("acao") == "criar" and r.get("tipo") == "despesa" and not r.get("parcela"):
            k = merchant_key(r["desc"])
            if k:
                groups[(src(r), k)].append((r["d"], -r["v"], r))

    for (sk, k), items in groups.items():
        file_rows = [x[2] for x in items if x[2] is not None]
        if not file_rows:
            continue
        r0 = file_rows[-1]
        existing = has_series(sk, r0["desc"])
        if existing:
            for x in file_rows:
                x["tags"].append("recorrente")
                x["notas"].append(f"Pagamento da conta recorrente \"{existing['nome']}\"")
            continue
        months = {d[:7] for d, _, _ in items}
        vals = [v for _, v, _ in items]
        days = [_d(d).day for d, _, _ in items]
        med_v, med_d = median(vals), median(days)
        regular = len(months) >= 2 and all(abs(v - med_v) <= max(0.35 * med_v if r0.get("cat") == "casa" else 0.15 * med_v, 1) for v in vals) \
            and all(min(abs(dd - med_d), 31 - abs(dd - med_d)) <= 6 for dd in days) and len(items) <= len(months) + 1
        sub_name = r0.get("assinatura")
        scheduled = any(x.get("agendado") for x in file_rows)
        if not (regular or sub_name or scheduled):
            continue
        nome = sub_name or (r0["desc"][:60])
        card = ctx.card(sk[1]) if sk[0] == "cartao" else None
        sid = "sr-" + _h(sk, k)[:8]
        pid = "serie:" + sid
        a = ctx.adj_of(pid)
        valor = round(float(a.get("valor") or vals[-1]), 2)
        dia = int(a.get("dia") or _d(r0["d"]).day)
        anual = bool(re.search(r"\b(anual|annual|yearly|12 meses)\b", _nn(r0["banco"])))
        dados = {"id": sid, "nome": nome, "cat": r0.get("cat") or "semcat", "valor": valor, "m": "BRL", "freq": "anual" if anual else "mensal",
                 "dia": max(1, min(31, dia)), "conta": (card or {}).get("liq", "") if card else sk[1], "match": k, "inicio": min(d for d, _, _ in items),
                 "fim": "", "st": "ativa", "auto": "importacao"}
        if anual:
            dados["mesAnual"] = _d(r0["d"]).month
        if card:
            dados["cartao"] = card["id"]
        why = ("Assinatura digital" if sub_name else "Pix agendado" if scheduled and not regular else f"Se repete todo mês ({len(months)} meses)")
        onde = f"no cartão {card['nome']}" if card else "nesta conta"
        ctx.propose(pid, "serie", f"Acompanhar {nome} em Contas a pagar",
                    f"{why}: cerca de {brl(valor)} por {'ano' if anual else 'mês'}, dia {dados['dia']}, {onde}.",
                    dados, [{"k": "valor", "label": "Valor", "tipo": "number", "valor": valor}, {"k": "dia", "label": "Dia", "tipo": "number", "valor": dados["dia"]}])
        for x in file_rows:
            x["tags"].append("recorrente")
            x["props"].append(pid)


# ----- investimentos -----
def _investments(ctx: Ctx, rows: list[dict], tid: str) -> None:
    agg: dict[str, dict] = {}
    for r in rows:
        inv = r.get("investimento")
        if not inv or r.get("acao") != "criar":
            continue
        inst = inv["inst"] or "Banco"
        key = f"{bank_key(inst)}:{_nn(inv['produto'])}"
        existing = next((a for a in ctx.assets if a.get("orig") == key), None)
        aid = existing["id"] if existing else "inv-" + _h(key)[:8]
        g = agg.setdefault(aid, {"key": key, "inv": inv, "inst": inst, "existing": existing, "aporte": 0.0, "resgate": 0.0, "rend": 0.0, "rows": [], "last": r["d"]})
        amt = abs(r["v"])
        g["aporte" if inv["mov"] == "aporte" else "resgate" if inv["mov"] == "resgate" else "rend"] += amt
        g["rows"].append(r)
        g["last"] = max(g["last"], r["d"])
    for aid, g in agg.items():
        inv, inst, ex = g["inv"], g["inst"], g["existing"]
        net = round(g["aporte"] - g["resgate"], 2)
        if inv["produto"] == "Corretora":
            nome, tk = f"Saldo na {inst}", re.sub(r"[^A-Z0-9]", "", _nn(inst).upper())[:10] or "CORRETORA"
        else:
            nome, tk = f"{inv['produto']} {inst}", (re.sub(r"[^A-Z0-9]", "", _nn(inv["produto"]).upper())[:8] + "-" + re.sub(r"[^A-Z0-9]", "", _nn(inst).upper())[:4]).strip("-")
        pid = "ativo:" + aid
        a = ctx.adj_of(pid)
        if ex:
            base = float(ex.get("qtd") or 0) * float(ex.get("cot") or 0)
            atual = max(0.0, round(base + net, 2))
            titulo = f"Atualizar {ex['nome']}"
            det = f"Aplicações de {brl(g['aporte'])} e resgates de {brl(g['resgate'])} neste extrato. Valor estimado: {brl(atual)}."
        else:
            atual = max(0.0, net)
            titulo = f"Registrar {nome} em Investimentos"
            det = (f"Aplicações de {brl(g['aporte'])} e resgates de {brl(g['resgate'])} neste extrato. "
                   f"Saldo aplicado estimado: {brl(atual)}. Informe o valor atual que aparece no app do banco.")
        valor = float(a["valor_atual"]) if a.get("valor_atual") not in (None, "") else atual
        dados = {"id": aid, "orig": g["key"], "nome": (ex or {}).get("nome", nome), "tk": (ex or {}).get("tk", tk or "APLIC"), "classe": inv["classe"],
                 "inst": inst, "net": net, "valor": round(valor, 2), "dt": g["last"], "existe": bool(ex), "rend": g["rend"]}
        ok = ctx.propose(pid, "ativo", titulo, det, dados, [{"k": "valor_atual", "label": "Valor atual", "tipo": "number", "valor": round(valor, 2)}])
        for r in g["rows"]:
            r["extra"]["_ativo"] = aid if ok else None
            r["props"].append(pid)


# ----- saldo -----
def _balance(ctx: Ctx, rows: list[dict], origin: dict, tid: str) -> None:
    legs: dict[str, list[tuple[str, float]]] = defaultdict(list)
    for r in rows:
        if r.get("acao") == "conciliar" and r.get("conta_pag"):
            legs[r["conta_pag"]].append((r["d"], r.get("v_conta", r["v"])))
        if r.get("acao") != "criar":
            continue
        if r.get("conta"):
            legs[r["conta"]].append((r["d"], r.get("v_conta", r["v"]) if r.get("tipo") == "pagamento_fatura" else r["v"]))
        for c in r["cria"]:
            if c.get("conta") and c.get("st") != "previsto":
                legs[c["conta"]].append((c["d"], c["v"]))
    today = ctx.today.isoformat()
    for p in ctx.props.values():
        if p["tipo"] != "conta":
            continue
        aid = p["dados"]["id"]
        created = legs.get(aid, [])
        a = ctx.adj_of(p["id"])
        first = min((d for d, _ in created), default=today)
        ref = (_d(first) - timedelta(days=1)).isoformat()
        is_target = aid == tid
        if a.get("saldo_atual") not in (None, ""):
            si = float(a["saldo_atual"]) - sum(v for d, v in created if d <= today)
            how = "calculado a partir do saldo atual informado"
        elif is_target and origin.get("saldo_ini") is not None:
            si, ref = origin["saldo_ini"], origin.get("data_saldo_ini") or ref
            how = "saldo anterior informado no extrato"
        elif is_target and origin.get("saldo_fim") is not None:
            si = origin["saldo_fim"] - sum(v for d, v in created if d <= (origin.get("data_saldo_fim") or "9999"))
            how = "calculado pelo saldo final do extrato"
        else:
            si, how = 0.0, None
        if ref > today:
            ref = today
        p["dados"]["si"], p["dados"]["ref"] = round(si, 2), ref
        p["detalhe"] = p["detalhe"].split(" Saldo inicial")[0] + (f" Saldo inicial em {_d(ref).strftime('%d/%m/%Y')}: {brl(si)} ({how})." if how else " Saldo inicial ainda desconhecido: informe o saldo atual para o app calcular.")

    acc = ctx.account(tid)
    if acc is None or ("conta:" + tid) in ctx.props or origin.get("saldo_fim") is None or not origin.get("data_saldo_fim"):
        return
    until = origin["data_saldo_fim"]
    calc = float(acc.get("si") or 0) + sum(float(t.get("v") or 0) for t in ctx.T if t.get("conta") == tid and t.get("st") in ACTIVE and t["d"] <= until)
    calc += sum(v for d, v in legs.get(tid, []) if d <= until)
    diff = round(origin["saldo_fim"] - calc, 2)
    if abs(diff) < 0.01:
        return
    ctx.propose("ajuste:" + tid, "ajuste", f"Ajustar o saldo de {acc['nome']}",
                f"O extrato informa {brl(origin['saldo_fim'])} em {_d(until).strftime('%d/%m/%Y')} e o app calcula {brl(calc)}. "
                f"Um ajuste de {brl(diff)} deixa os dois iguais.", {"conta": tid, "v": diff, "d": until})


# ---------------------------------------------------------------------------
# Confirmação
# ---------------------------------------------------------------------------
def build_changes(state: dict, result: dict, edits: dict, today: date, hora: str, file_meta: dict) -> tuple[dict, dict]:
    """Transforma a análise (com as edições do usuário por linha) nas gravações. Devolve (changes, resumo)."""
    rows, props = result["_rows"], [p for p in result["_props"] if p["marcado"]]
    pmap = {p["id"]: p for p in props}
    cols = state["collections"]
    T = {t["id"]: t for t in cols.get("transactions", [])}
    state_cards = cols.get("cards", [])
    up: dict[str, list] = defaultdict(list)
    tx_out: dict[str, dict] = {}
    updated: dict[str, dict] = {}
    arq = result["nome_arquivo"]
    h_imp = [{"d": today.isoformat(), "h": hora, "a": "Importado de " + arq, "u": "Sistema"}]

    def touch(tid: str, **fields: Any) -> None:
        if tid in tx_out:
            tx_out[tid].update(fields)
            return
        base = updated.get(tid) or (dict(T[tid]) if tid in T else None)
        if base is None:
            return
        base.update(fields)
        updated[tid] = base

    # Entidades novas
    for p in props:
        d = {k: v for k, v in p["dados"].items() if not k.startswith("_")}
        if p["tipo"] == "conta":
            d.pop("saldo_atual", None)
            up["accounts"].append(d)
        elif p["tipo"] == "cartao":
            if d.get("mod") == "debito":
                d.pop("fecha", None)
                d.pop("venc", None)
            up["cards"].append(d)
        elif p["tipo"] == "datas":
            card = next((c for c in state_cards if c["id"] == d["id"]), None)
            if card:
                up["cards"].append({**card, "fecha": int(d["fecha"]), "venc": int(d["venc"])})
        elif p["tipo"] == "categoria":
            up["categories"].append(d)
        elif p["tipo"] == "serie":
            up["series"].append(d)

    novos = conc = 0
    for r in rows:
        e = (edits or {}).get(str(r["pos"])) or {}
        acao = e.get("acao") or r.get("acao")
        if r.get("erro") or acao == "ignorar":
            continue
        if acao == "conciliar" and r.get("match"):
            m = T.get(r["match"])
            if not m:
                continue
            fields = {"ext": r.get("ext") or f"{arq}#{r['pos']}", "arq": arq, "pos": r["pos"],
                      "st": "confirmado" if m.get("st") == "previsto" else "conciliado",
                      "hist": (m.get("hist") or []) + [{"d": today.isoformat(), "h": hora, "a": "Conciliado na importação de " + arq, "u": "Sistema"}]}
            if m.get("st") == "previsto":
                fields["d"] = r["d"]
                if r.get("tipo") != "pagamento_fatura":
                    fields["v"] = r["v"]
            if r["extra"].get("fat") and m.get("cartao"):
                fields["fat"] = r["extra"]["fat"]
            if r.get("conta_pag"):
                fields.update(conta=r["conta_pag"], st="confirmado", v=r.get("v_conta", r["v"]) if r.get("tipo") == "pagamento_fatura" else r["v"])
            touch(m["id"], **fields)
            conc += 1
            if r.get("parcela"):
                for c in r["cria"]:
                    if c.get("_prop") in pmap:
                        _add_tx(tx_out, c, h_imp)
            continue
        tipo = e.get("tipo") or r["tipo"]
        tx = {"id": r["id"], "d": r["d"], "desc": (e.get("desc") or r["desc"]).strip()[:500], "tipo": tipo, "v": r.get("v_conta", r["v"]) if tipo == "pagamento_fatura" else r["v"],
              "m": "BRL", "st": "previsto" if r["d"] > today.isoformat() else "confirmado", "og": "importacao",
              "conta": r.get("conta"), "cartao": r.get("cartao"), "cat": e.get("cat") or r.get("cat") or "semcat",
              "sub": e.get("sub") if e.get("cat") else (r.get("sub") or ""), "ext": r.get("ext"), "arq": arq, "pos": r["pos"],
              "banco": r["banco"][:500], "hist": [dict(x) for x in h_imp]}
        if r.get("dc"):
            tx["dc"] = r["dc"]
        changed_type = tipo != r["tipo"]
        for k, v in r["extra"].items():
            if k.startswith("_") or (changed_type and k in ("tid", "fat", "pai", "reembolso")):
                continue
            tx[k] = v
        if changed_type:
            if tipo != "pagamento_fatura" and r["tipo"] == "pagamento_fatura":
                tx["v"] = r.get("v_conta", r["v"])
                if r.get("v_conta") is not None:
                    tx["cartao"] = None
            if tipo in ("receita", "despesa", "estorno") and tx["cat"] in ("transf", "invest", "fatura"):
                tx["cat"] = "semcat" if tipo != "receita" else "outrasrec"
        if not tx.get("conta") and not tx.get("cartao"):
            continue
        tx = {k: v for k, v in tx.items() if v is not None}
        tx_out[tx["id"]] = tx
        novos += 1
        if not changed_type:
            for c in r["cria"]:
                if c.get("_prop") and c["_prop"] not in pmap:
                    continue
                _add_tx(tx_out, c, h_imp)
            for u in r["atualiza"]:
                touch(u["id"], **u["set"])
            if r.get("estorna"):
                oid, in_file = r["estorna"]
                if in_file:
                    if oid in tx_out:
                        tx_out[oid]["estornado"] = True
                else:
                    touch(oid, estornado=True)
            aid = r["extra"].get("_ativo")
            if aid and ("ativo:" + aid) in pmap:
                inv = r["investimento"]
                up["inv_movs"].append({"id": "mv-" + _h(r["id"])[:12], "d": r["d"], "tipo": inv["mov"], "ativo": aid, "qtd": 0,
                                       "v": abs(r["v"]), "conta": r["conta"], "obs": "Importado de " + arq})

    # Pendências de estorno ligadas a linhas criadas depois
    for r in rows:
        if r.get("estorna") and r["estorna"][1] and r["id"] in tx_out and r["estorna"][0] in tx_out:
            tx_out[r["estorna"][0]]["estornado"] = True

    # Aplicações
    assets = {a["id"]: a for a in cols.get("assets", [])}
    for p in props:
        if p["tipo"] != "ativo":
            continue
        d = p["dados"]
        if d["existe"] and d["id"] in assets:
            a = dict(assets[d["id"]])
            if float(a.get("qtd") or 0) == 1:
                a["pm"] = max(0.0, round(float(a.get("pm") or 0) + d["net"], 2))
                a["cot"] = d["valor"]
            a["dt"] = max(a.get("dt") or d["dt"], d["dt"])
            up["assets"].append(a)
        else:
            up["assets"].append({"id": d["id"], "nome": d["nome"], "tk": d["tk"] or "APLIC", "classe": d["classe"], "inst": d["inst"],
                                 "qtd": 1, "pm": max(0.0, d["net"]), "cot": d["valor"], "m": "BRL", "dt": d["dt"], "orig": d["orig"], "auto": "importacao"})

    # Ajuste de saldo
    for p in props:
        if p["tipo"] == "ajuste":
            d = p["dados"]
            tid = "tx-" + _h("ajuste", d["conta"], d["d"], file_meta.get("id"))[:14]
            tx_out[tid] = {"id": tid, "d": d["d"], "desc": "Ajuste de saldo pelo extrato", "tipo": "ajuste", "v": d["v"], "m": "BRL",
                           "st": "confirmado", "og": "importacao", "conta": d["conta"], "cat": "ajuste", "hist": [dict(x) for x in h_imp]}

    up["transactions"] = list(updated.values()) + list(tx_out.values())

    # Histórico, documento e auditoria
    summ = result["resumo"]
    target = result["alvo"]["id"]
    dup, inv_n = summ["duplicados"], summ["invalidos"]
    imp_id = "im-" + _h(file_meta.get("id"), today, hora, novos)[:10]
    up["imports"].append({"id": imp_id, "arq": arq, "conta": target, "d": today.isoformat(), "h": hora, "lidos": summ["lidos"], "novos": novos,
                          "dup": dup, "rev": conc, "inv": inv_n, "res": "Concluída com falhas" if inv_n else "Concluída", "file": file_meta.get("id")})
    configs = [p["titulo"] for p in props if p["tipo"] != "conta" or not p["fixo"]]
    created = [p["titulo"] for p in props]
    per = summ["periodo"]
    log = [f"{summ['lidos']} registros lidos ({result['rotulo']})", f"{novos} lançamentos criados", f"{conc} conciliados com lançamentos existentes",
           f"{dup} duplicados ignorados"]
    if inv_n:
        log.append(f"{inv_n} não processados: " + ", ".join(f"linha {r['pos']} ({(r['erro'] or '').lower()})" for r in rows if r.get("erro")))
    if created:
        log.append("Configurado automaticamente: " + "; ".join(created))
    docs = cols.get("docs", [])
    doc = next((x for x in docs if x.get("file") == file_meta.get("id") and not x.get("del")), None)
    alvo_nome = _alvo_nome(state, props, result["alvo"])
    per_txt = f"{_d(per[0]).strftime('%d/%m/%Y')} a {_d(per[1]).strftime('%d/%m/%Y')}" if per and per[0] else "—"
    if doc:
        doc = dict(doc)
        doc.update(st="com falhas" if inv_n else "processado", per=per_txt, assoc=alvo_nome, log=(doc.get("log") or []) + log)
    else:
        doc = {"id": "d-" + _h(file_meta.get("id"))[:10], "nome": arq, "tipo": "Fatura" if result["alvo"]["tipo"] == "cartao" else "Extrato",
               "env": today.isoformat(), "per": per_txt, "st": "com falhas" if inv_n else "processado", "assoc": alvo_nome, "log": log, "file": file_meta.get("id")}
    up["docs"].append(doc)
    up["audit"].append({"id": "au-" + _h(imp_id)[:10], "d": today.isoformat(), "h": hora, "a": "Importação",
                        "r": f"{arq}: {novos} novos, {conc} conciliados, {dup} duplicados, {inv_n} inválidos" + (f" · {len(configs)} configurações automáticas" if configs else ""), "u": "Você"})

    settings = None
    holders = result["titular"]["nomes"]
    cur = state.get("settings") or {}
    if holders and (set(holders) != set(cur.get("titulares") or [])):
        settings = dict(cur)
        settings["titulares"] = holders
        if (cur.get("nome") or "").strip().lower() in ("", "você", "voce"):
            settings["nome"] = holders[0]
    changes = {"upserts": {k: v for k, v in up.items() if v}, "deletes": {}}
    if settings:
        changes["settings"] = settings
    return changes, {"novos": novos, "conciliados": conc, "duplicados": dup, "invalidos": inv_n, "configuracoes": created}


def _add_tx(tx_out: dict, c: dict, h_imp: list) -> None:
    t = {k: v for k, v in c.items() if not k.startswith("_") and v is not None}
    t.setdefault("m", "BRL")
    t.setdefault("hist", [dict(x) for x in h_imp])
    tx_out[t["id"]] = t


def _alvo_nome(state: dict, props: list, alvo: dict) -> str:
    pool = state["collections"].get("cards" if alvo["tipo"] == "cartao" else "accounts", []) + [p["dados"] for p in props if p["tipo"] in ("conta", "cartao")]
    x = next((e for e in pool if e["id"] == alvo["id"]), None)
    return x["nome"] if x else "—"


def now_hm() -> str:
    return datetime.now().strftime("%H:%M")
