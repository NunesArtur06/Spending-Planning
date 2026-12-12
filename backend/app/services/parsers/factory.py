from app.services.parsers.banco_brasil import BancoDoBrasilCsvParser
from app.services.parsers.base import (
    StatementParser,
    decode_bytes,
    normalize_text,
    read_csv_rows,
)
from app.services.parsers.dynamic_csv import DynamicCustomCsvParser
from app.services.parsers.nubank_account import NubankAccountCsvParser
from app.services.parsers.nubank_card import NubankCardCsvParser
from app.services.parsers.ofx_parser import UniversalOfxParser

PARSER_REGISTRY: dict[str, type[StatementParser]] = {
    "bb_csv": BancoDoBrasilCsvParser,
    "banco_do_brasil_csv": BancoDoBrasilCsvParser,
    "nubank_account_csv": NubankAccountCsvParser,
    "nubank_card_csv": NubankCardCsvParser,
    "ofx": UniversalOfxParser,
    "dynamic_csv": DynamicCustomCsvParser,
}

PARSER_LABELS: dict[str, str] = {
    "bb_csv": "Banco do Brasil (CSV)",
    "nubank_account_csv": "Nubank Conta (CSV)",
    "nubank_card_csv": "Nubank Fatura do Cartão (CSV)",
    "ofx": "OFX/QFX (qualquer banco)",
    "dynamic_csv": "CSV genérico com mapeamento de colunas",
}


def detect_preset(raw_bytes: bytes, filename: str = "") -> str | None:
    """Identifica o formato pelo conteúdo. Retorna None quando não reconhece (CSV genérico)."""
    lower_name = (filename or "").lower()
    head = raw_bytes[:4096].lstrip(b"\xef\xbb\xbf").lstrip()
    if lower_name.endswith((".ofx", ".qfx")) or head.upper().startswith((b"OFXHEADER", b"<?XML", b"<OFX")):
        return "ofx"

    headers, _ = read_csv_rows(decode_bytes(raw_bytes[:8192]))
    norm = {normalize_text(h) for h in headers}
    if {"data", "valor", "identificador"} <= norm:
        return "nubank_account_csv"
    if {"date", "title", "amount"} <= norm:
        return "nubank_card_csv"
    if "data" in norm and "valor" in norm and norm & {"historico", "lancamento", "descricao"}:
        if norm & {"dependencia origem", "data do balancete", "tipo lancamento", "detalhes", "descricao complementar"}:
            return "bb_csv"
    return None


def get_parser(parser_preset: str | None, filename: str = "", raw_bytes: bytes | None = None) -> StatementParser:
    """
    Escolhe o parser. O formato detectado no conteúdo tem prioridade sobre o preset da conta
    quando os dois divergem (ex.: CSV enviado para uma conta configurada como OFX).
    """
    key = (parser_preset or "dynamic_csv").strip().lower()
    detected = detect_preset(raw_bytes, filename) if raw_bytes is not None else None
    if detected is None and (filename or "").lower().endswith((".ofx", ".qfx")):
        detected = "ofx"
    if detected and detected != key:
        key = detected
    elif key == "ofx" and detected is None and raw_bytes is not None:
        key = "dynamic_csv"
    return PARSER_REGISTRY.get(key, DynamicCustomCsvParser)()
