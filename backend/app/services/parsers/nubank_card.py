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


class NubankCardCsvParser(StatementParser):
    """
    Parses Nubank Credit Card CSV exports:
    - Separator ','
    - Dates YYYY-MM-DD
    - Columns: date,title,amount
    - Inverts purchase sign so positive card charges become negative (< 0) expenses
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
        date_col = col_map.get("date") or df.columns[0]
        title_col = col_map.get("title") or df.columns[1]
        amount_col = col_map.get("amount") or df.columns[2]

        results: list[ParsedTransaction] = []
        for _, row in df.iterrows():
            raw_date = str(row[date_col]).strip()
            raw_title = str(row[title_col]).strip()
            if not raw_date or not raw_title:
                continue

            occurred = parse_date_flex(raw_date)
            raw_amount = parse_number(str(row[amount_col]), fmt="US")
            # Invert sign: positive purchases in Nubank Card CSV become < 0 expenses
            amount = round(-raw_amount, 2)
            ext_id = compute_external_hash(user_id, account_id, occurred, amount, raw_title)

            results.append(
                ParsedTransaction(
                    external_id=ext_id,
                    occurred_at=occurred,
                    amount=amount,
                    raw_description=raw_title,
                    clean_description=clean_description(raw_title),
                    suggested_kind="expense" if amount < 0 else "income",
                    source_file=filename,
                )
            )
        return results
