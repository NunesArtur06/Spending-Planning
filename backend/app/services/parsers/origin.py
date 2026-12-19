"""
Origem de um extrato: de qual banco ele vem, se é de conta ou de cartão, o número da conta
e os saldos que o arquivo informa. Serve para identificar (ou criar) a conta e o cartão certos.
"""

import io
import re
from datetime import date

from app.services.parsers.base import decode_bytes, find_column, normalize_text, parse_date_flex, parse_number, read_csv_rows

# Código de compensação → nome curto do banco
BANK_CODES = {
    "001": "Banco do Brasil", "003": "Banco da Amazônia", "004": "Banco do Nordeste", "033": "Santander",
    "041": "Banrisul", "070": "BRB", "077": "Inter", "085": "Ailos", "102": "XP", "104": "Caixa",
    "121": "Agibank", "197": "Stone", "208": "BTG Pactual", "212": "Banco Original", "237": "Bradesco",
    "260": "Nubank", "290": "PagBank", "318": "BMG", "323": "Mercado Pago", "336": "C6 Bank", "341": "Itaú",
    "380": "PicPay", "389": "Mercantil", "403": "Cora", "422": "Safra", "536": "Neon", "623": "Pan",
    "655": "Votorantim", "746": "Modal", "748": "Sicredi", "756": "Sicoob",
}

# Nomes como aparecem em descrições de extrato → nome curto
BANK_ALIASES = [
    (r"\bnu ?pagamentos\b|\bnubank\b|\bnu financeira\b", "Nubank"),
    (r"\bbco do brasil\b|\bbanco do brasil\b|\bbb\b", "Banco do Brasil"),
    (r"\bitau\b|\bitau unibanco\b", "Itaú"),
    (r"\bbradesco\b", "Bradesco"),
    (r"\bcaixa economica\b|\bcef\b|\bcaixa\b", "Caixa"),
    (r"\bsantander\b", "Santander"),
    (r"\bbanco inter\b|\binter\b", "Inter"),
    (r"\bc6\b|\bc6 bank\b", "C6 Bank"),
    (r"\bpicpay\b", "PicPay"),
    (r"\bmercado ?pago\b", "Mercado Pago"),
    (r"\bpagseguro\b|\bpagbank\b", "PagBank"),
    (r"\bneon\b", "Neon"),
    (r"\bsicoob\b", "Sicoob"),
    (r"\bsicredi\b", "Sicredi"),
    (r"\bbtg\b", "BTG Pactual"),
    (r"\boriginal\b", "Banco Original"),
    (r"\bbrb\b|\bbanco de brasilia\b", "BRB"),
    (r"\bxp\b|\bxp investimentos\b", "XP"),
    (r"\bstone\b", "Stone"),
    (r"\bcora\b", "Cora"),
    (r"\bwill ?bank\b", "Will Bank"),
    (r"\bnext\b", "Next"),
    (r"\bbanrisul\b", "Banrisul"),
    (r"\bsafra\b", "Safra"),
    (r"\bagibank\b", "Agibank"),
    (r"\bbanco pan\b", "Pan"),
]

# Bancos digitais cujas contas são "conta de pagamento"
PAYMENT_ACCOUNT_BANKS = {"Nubank", "PicPay", "Mercado Pago", "PagBank", "Neon", "Stone", "Cora"}


def bank_from_text(text: str) -> str | None:
    n = normalize_text(text)
    for pattern, name in BANK_ALIASES:
        if re.search(pattern, n):
            return name
    return None


def bank_key(name: str | None) -> str:
    """Chave para comparar instituições ('Banco do Brasil' == 'BB' == 'BCO DO BRASIL S.A.')."""
    if not name:
        return ""
    return normalize_text(bank_from_text(name) or name)


def _origin(**kw) -> dict:
    base = {"tipo": None, "inst": None, "cod": None, "ident": "", "chave": None, "saldo_ini": None,
            "data_saldo_ini": None, "saldo_fim": None, "data_saldo_fim": None, "data_arquivo": None, "fim": None}
    base.update(kw)
    return base


def detect_origin(raw: bytes, filename: str, preset: str | None) -> dict:
    name = filename or ""
    if preset == "nubank_account_csv":
        m = re.search(r"NU_(\d{4,})_", name, re.I)
        num = m.group(1) if m else ""
        return _origin(tipo="conta", inst="Nubank", cod="260", ident=f"Conta ••••{num[-4:]}" if num else "",
                       chave=f"nubank:conta:{num}" if num else "nubank:conta")
    if preset == "nubank_card_csv":
        m = re.search(r"(\d{4}-\d{2}-\d{2})", name)
        data = None
        if m:
            try:
                data = date.fromisoformat(m.group(1)).isoformat()
            except ValueError:
                data = None
        return _origin(tipo="cartao", inst="Nubank", cod="260", chave="nubank:cartao", data_arquivo=data)
    if preset in ("bb_csv", "banco_do_brasil_csv"):
        return _bb_origin(raw)
    if preset == "ofx":
        return _ofx_origin(raw)
    return _origin()


def _bb_origin(raw: bytes) -> dict:
    """O extrato do BB traz linhas 'Saldo Anterior' e 'S A L D O' com os saldos do período."""
    o = _origin(tipo="conta", inst="Banco do Brasil", cod="001", chave="bb:conta")
    headers, rows = read_csv_rows(decode_bytes(raw))
    di, hi, vi = find_column(headers, "data", "data lancamento"), find_column(headers, "lancamento", "historico", "descricao"), find_column(headers, "valor", "valor (r$)")
    if di is None or hi is None or vi is None:
        return o
    for row in rows:
        if len(row) <= max(di, hi, vi):
            continue
        desc = normalize_text(row[hi])
        try:
            d = parse_date_flex(row[di]).isoformat()
            raw_val = row[vi]
            v = parse_number(raw_val, fmt="US" if ("." in raw_val and "," not in raw_val) else "BR")
        except Exception:
            continue
        if desc == "saldo anterior" and o["saldo_ini"] is None:
            o["saldo_ini"], o["data_saldo_ini"] = v, d
        elif desc in ("s a l d o", "saldo", "saldo do dia", "saldo atual", "saldo final"):
            o["saldo_fim"], o["data_saldo_fim"] = v, d
    return o


def _ofx_origin(raw: bytes) -> dict:
    from ofxparse import OfxParser
    from ofxparse.ofxparse import AccountType

    from app.services.parsers.ofx_parser import _normalize_ofx_bytes

    try:
        ofx = OfxParser.parse(io.BytesIO(_normalize_ofx_bytes(raw)))
    except Exception:
        return _origin()
    accounts = list(getattr(ofx, "accounts", None) or []) or ([ofx.account] if getattr(ofx, "account", None) else [])
    if not accounts:
        return _origin()
    acc = accounts[0]
    cod = re.sub(r"\D", "", str(getattr(acc, "routing_number", "") or ""))[-3:].zfill(3) if getattr(acc, "routing_number", None) else None
    org = getattr(getattr(acc, "institution", None), "organization", None) or ""
    inst = BANK_CODES.get(cod or "") or bank_from_text(org) or (org.strip() or None)
    acct_id = re.sub(r"\s", "", str(getattr(acc, "account_id", "") or ""))
    digits = re.sub(r"\D", "", acct_id)
    is_card = getattr(acc, "type", None) == AccountType.CreditCard
    st = getattr(acc, "statement", None)
    o = _origin(tipo="cartao" if is_card else "conta", inst=inst, cod=cod,
                chave=f"ofx:{cod or normalize_text(inst or 'banco')}:{'cartao' if is_card else 'conta'}:{digits or acct_id}",
                ident=(f"Conta ••••{digits[-4:]}" if digits and not is_card else ""),
                fim=(digits[-4:] if is_card and len(digits) >= 4 else None))
    if st is not None and getattr(st, "balance", None) is not None:
        bd = getattr(st, "balance_date", None) or getattr(st, "end_date", None)
        o["saldo_fim"] = round(float(st.balance), 2)
        o["data_saldo_fim"] = (bd.date() if hasattr(bd, "date") else bd).isoformat() if bd else None
    return o
