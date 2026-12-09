import io
import pandas as pd

from app.services.parsers.base import (
    ParsedTransaction,
    StatementParser,
    clean_description,
    compute_external_hash,
    decode_bytes,
    normalize_text,
    parse_date_flex,
    parse_number,
)


class NubankAccountCsvParser(StatementParser):
    """
    Parses Nubank Conta (checking) CSV exports:
    - Separator ','
    - UUID 'Identificador' column used as native external_id
    - Decimal values (e.g. -29.99)
    - Dates DD/MM/YYYY
    """

    def parse(
        self,
        raw_bytes: bytes,
        *,
        user_id: str,
        account_id: str,
        filename: str,
        custom_mapping: dict | None = None,
    ) -> list[ParsedTransaction]:
        text = decode_bytes(raw_bytes)
        df = pd.read_csv(
            io.StringIO(text),
            sep=",",
            dtype=str,
            keep_default_na=False,
        )

        col_map = {normalize_text(c): c for c in df.columns}
        date_col = col_map.get("data") or df.columns[0]
        val_col = col_map.get("valor") or df.columns[1]
        id_col = col_map.get("identificador")
        desc_col = col_map.get("descricao") or df.columns[-1]

        results: list[ParsedTransaction] = []
        for _, row in df.iterrows():
            raw_date = str(row[date_col]).strip()
            raw_desc = str(row[desc_col]).strip()
            if not raw_date or not raw_desc:
                continue

            occurred = parse_date_flex(raw_date)
            amount = parse_number(str(row[val_col]), fmt="US")
            native_id = str(row[id_col]).strip() if id_col else ""
            ext_id = native_id or compute_external_hash(user_id, account_id, occurred, amount, raw_desc)

            results.append(
                ParsedTransaction(
                    external_id=ext_id,
                    occurred_at=occurred,
                    amount=amount,
                    raw_description=raw_desc,
                    clean_description=clean_description(raw_desc),
                    suggested_kind="income" if amount > 0 else "expense",
                    source_file=filename,
                )
            )
        return results
