from app.services.parsers.base import (
    OccurrenceCounter,
    ParsedTransaction,
    StatementParseError,
    StatementParser,
    clean_description,
    decode_bytes,
    find_column,
    kind_from_amount,
    parse_date_flex,
    parse_number,
    read_csv_rows,
)


class NubankAccountCsvParser(StatementParser):
    """
    Extrato da conta Nubank: Data,Valor,Identificador,Descrição
    - A coluna 'Identificador' (UUID) é usada como external_id nativo.
    - Valores com ponto decimal (-29.99), datas DD/MM/YYYY.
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
        headers, rows = read_csv_rows(decode_bytes(raw_bytes), delimiter=",")
        if not headers:
            return []

        date_idx = find_column(headers, "data")
        val_idx = find_column(headers, "valor")
        id_idx = find_column(headers, "identificador")
        desc_idx = find_column(headers, "descricao")
        if date_idx is None or val_idx is None or desc_idx is None:
            raise StatementParseError("não parece um extrato da conta Nubank (esperado: Data,Valor,Identificador,Descrição).")

        counter = OccurrenceCounter()
        results: list[ParsedTransaction] = []
        for line_no, row in enumerate(rows, start=2):
            if len(row) <= max(date_idx, val_idx, desc_idx):
                continue
            raw_date, raw_desc = row[date_idx], row[desc_idx]
            if not raw_date or not raw_desc:
                continue
            try:
                occurred = parse_date_flex(raw_date)
                amount = parse_number(row[val_idx], fmt="US")
            except StatementParseError as exc:
                raise StatementParseError(exc.message, row=line_no) from exc

            native_id = row[id_idx] if id_idx is not None and len(row) > id_idx else ""
            ext_id = native_id or counter.external_id(user_id, account_id, occurred, amount, raw_desc)

            results.append(
                ParsedTransaction(
                    external_id=ext_id,
                    occurred_at=occurred,
                    amount=amount,
                    raw_description=raw_desc,
                    clean_description=clean_description(raw_desc),
                    suggested_kind=kind_from_amount(amount),
                    source_file=filename,
                )
            )
        return results
