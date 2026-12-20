from app.services.parsers.base import (
    OccurrenceCounter,
    ParsedTransaction,
    StatementParseError,
    StatementParser,
    decode_bytes,
    find_column,
    parse_date_flex,
    parse_number,
    read_csv_rows,
)


class NubankCardCsvParser(StatementParser):
    """
    Fatura do cartão Nubank: date,title,amount (datas YYYY-MM-DD).
    Compras vêm positivas no CSV e viram despesas negativas; estornos e pagamentos viram positivos.
    """

    def parse(
        self,
        raw_bytes: bytes,
        *,
        user_id: str,
        account_id: str,
    ) -> list[ParsedTransaction]:
        headers, rows = read_csv_rows(decode_bytes(raw_bytes), delimiter=",")
        if not headers:
            return []

        date_idx = find_column(headers, "date", "data")
        title_idx = find_column(headers, "title", "descricao", "estabelecimento")
        amount_idx = find_column(headers, "amount", "valor")
        cat_idx = find_column(headers, "category", "categoria")
        if date_idx is None or title_idx is None or amount_idx is None:
            raise StatementParseError("não parece uma fatura do cartão Nubank (esperado: date,title,amount).")

        counter = OccurrenceCounter()
        results: list[ParsedTransaction] = []
        for line_no, row in enumerate(rows, start=2):
            if len(row) <= max(date_idx, title_idx, amount_idx):
                continue
            raw_date, raw_title = row[date_idx], row[title_idx]
            if not raw_date or not raw_title:
                continue
            try:
                occurred = parse_date_flex(raw_date)
                amount = round(-parse_number(row[amount_idx], fmt="US"), 2)
            except StatementParseError as exc:
                raise StatementParseError(exc.message, row=line_no) from exc

            results.append(
                ParsedTransaction(
                    external_id=counter.external_id(user_id, account_id, occurred, amount, raw_title),
                    occurred_at=occurred,
                    amount=amount,
                    raw_description=raw_title,
                    raw_category=(row[cat_idx] or None) if cat_idx is not None and len(row) > cat_idx else None,
                )
            )
        return results
