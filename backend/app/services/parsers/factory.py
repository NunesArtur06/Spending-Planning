from app.services.parsers.banco_brasil import BancoDoBrasilCsvParser
from app.services.parsers.base import StatementParser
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


def get_parser(parser_preset: str | None, filename: str = "") -> StatementParser:
    lower_name = (filename or "").lower()
    if lower_name.endswith(".ofx") or lower_name.endswith(".qfx"):
        return UniversalOfxParser()
    key = (parser_preset or "dynamic_csv").strip().lower()
    parser_cls = PARSER_REGISTRY.get(key, DynamicCustomCsvParser)
    return parser_cls()
