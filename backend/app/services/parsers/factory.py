from app.services.parsers.banco_brasil import BancoDoBrasilCsvParser
from app.services.parsers.base import (
    StatementParseError,
    StatementParser,
    decode_bytes,
    normalize_text,
    read_csv_rows,
)
from app.services.parsers.nubank_account import NubankAccountCsvParser
from app.services.parsers.nubank_card import NubankCardCsvParser
from app.services.parsers.ofx_parser import UniversalOfxParser

PARSER_REGISTRY: dict[str, type[StatementParser]] = {
    "bb_csv": BancoDoBrasilCsvParser,
    "banco_do_brasil_csv": BancoDoBrasilCsvParser,
    "nubank_account_csv": NubankAccountCsvParser,
    "nubank_card_csv": NubankCardCsvParser,
    "ofx": UniversalOfxParser,
}

PARSER_LABELS: dict[str, str] = {
    "bb_csv": "Banco do Brasil (CSV)",
    "nubank_account_csv": "Nubank Conta (CSV)",
    "nubank_card_csv": "Nubank Fatura do Cartão (CSV)",
    "ofx": "OFX/QFX (qualquer banco)",
}


def detect_preset(raw_bytes: bytes, filename: str = "") -> str | None:
    """Identifica o formato pelo conteúdo. Retorna None quando não reconhece (CSV genérico)."""
    lower_name = (filename or "").lower()
    head = raw_bytes[:4096].lstrip(b"\xef\xbb\xbf").lstrip()
    if lower_name.endswith((".ofx", ".qfx")) or head.upper().startswith((b"OFXHEADER", b"<?XML", b"<OFX")):
        return "ofx"

    headers, _ = read_csv_rows(decode_bytes(raw_bytes[:8192]))
    norm = {normalize_text(h) for h in headers}
    # Arquivo com a instituição em cada linha (agregadores, Open Finance, "Minhas Finanças" do BB):
    # pode misturar contas e cartões de vários bancos, então vai para o leitor automático
    if norm & {"instituicao", "banco", "instituicao financeira"} and norm & {"origem", "conta", "agencia", "numero da conta"}:
        return None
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
    key = (parser_preset or "").strip().lower()
    detected = detect_preset(raw_bytes, filename) if raw_bytes is not None else None
    if detected is None and (filename or "").lower().endswith((".ofx", ".qfx")):
        detected = "ofx"
    if detected and detected != key:
        key = detected
    if key not in PARSER_REGISTRY:
        raise StatementParseError("Formato sem leitor próprio: use o leitor automático de CSV.")
    return PARSER_REGISTRY[key]()
