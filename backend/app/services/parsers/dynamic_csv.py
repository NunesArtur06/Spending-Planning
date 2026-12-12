from app.services.parsers.base import (
    MappingRequiredError,
    OccurrenceCounter,
    ParsedTransaction,
    StatementParseError,
    StatementParser,
    clean_description,
    decode_bytes,
    kind_from_amount,
    parse_date_flex,
    parse_number,
    read_csv_rows,
)


class DynamicCustomCsvParser(StatementParser):
    """
    CSV genérico guiado por custom_mapping:
    {
      "delimiter": ";",
      "date_col": "Data_Mov",
      "description_col": "Hist_Lancamento",
      "amount_col": "Vlr_Doc",            # ou "debit_col" + "credit_col"
      "number_format": "BR" | "US",
      "invert_sign": false,               # true para faturas que listam compras como positivas
      "skip_rows": 0                      # linhas de cabeçalho extra antes do cabeçalho real
    }
    Sem mapeamento válido, levanta MappingRequiredError com cabeçalho e 5 linhas de amostra.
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
        mapping = custom_mapping or {}
        skip = int(mapping.get("skip_rows") or 0)
        if skip:
            text = "\n".join(text.splitlines()[skip:])
        headers, body = read_csv_rows(text, mapping.get("delimiter"))

        has_amount = bool(mapping.get("amount_col")) or bool(mapping.get("debit_col") or mapping.get("credit_col"))
        if not (mapping.get("date_col") and mapping.get("description_col") and has_amount):
            raise MappingRequiredError(headers=headers, sample_rows=body[:5])
        if not headers:
            return []

        def idx(col: str | None) -> int | None:
            if not col:
                return None
            if col not in headers:
                raise MappingRequiredError(headers=headers, sample_rows=body[:5])
            return headers.index(col)

        d_idx = idx(mapping["date_col"])
        desc_idx = idx(mapping["description_col"])
        amt_idx = idx(mapping.get("amount_col"))
        debit_idx = idx(mapping.get("debit_col"))
        credit_idx = idx(mapping.get("credit_col"))
        num_fmt = str(mapping.get("number_format") or "BR").upper()
        invert = bool(mapping.get("invert_sign"))
        used = [i for i in (d_idx, desc_idx, amt_idx, debit_idx, credit_idx) if i is not None]

        counter = OccurrenceCounter()
        results: list[ParsedTransaction] = []
        for line_no, row in enumerate(body, start=2 + skip):
            if len(row) <= max(used):
                continue
            raw_date, raw_desc = row[d_idx], row[desc_idx]
            if not raw_date or not raw_desc:
                continue
            try:
                occurred = parse_date_flex(raw_date)
                if amt_idx is not None:
                    amount = parse_number(row[amt_idx], fmt=num_fmt)
                else:
                    debit = parse_number(row[debit_idx], fmt=num_fmt) if debit_idx is not None else 0.0
                    credit = parse_number(row[credit_idx], fmt=num_fmt) if credit_idx is not None else 0.0
                    amount = round(abs(credit) - abs(debit), 2)
            except StatementParseError as exc:
                raise StatementParseError(exc.message, row=line_no) from exc
            if invert:
                amount = -amount

            results.append(
                ParsedTransaction(
                    external_id=counter.external_id(user_id, account_id, occurred, amount, raw_desc),
                    occurred_at=occurred,
                    amount=amount,
                    raw_description=raw_desc,
                    clean_description=clean_description(raw_desc),
                    suggested_kind=kind_from_amount(amount),
                    source_file=filename,
                )
            )
        return results
