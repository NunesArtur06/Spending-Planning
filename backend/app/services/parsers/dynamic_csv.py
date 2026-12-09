import csv
import io

from app.services.parsers.base import (
    MappingRequiredError,
    ParsedTransaction,
    StatementParser,
    clean_description,
    compute_external_hash,
    decode_bytes,
    parse_date_flex,
    parse_number,
)


class DynamicCustomCsvParser(StatementParser):
    """
    Generic CSV parser guided by custom_mapping JSON:
    {
      "delimiter": ";",
      "date_col": "Data_Mov",
      "description_col": "Hist_Lancamento",
      "amount_col": "Vlr_Doc",
      "number_format": "BR" | "US"
    }
    Raises MappingRequiredError with headers and first 5 rows when mapping is missing.
    """

    def _sniff_rows(self, text: str, delimiter: str | None = None) -> tuple[str, list[str], list[list[str]]]:
        lines = [ln for ln in text.splitlines() if ln.strip()]
        if not lines:
            return ",", [], []

        sep = delimiter
        if not sep:
            first = lines[0]
            sep = ";" if first.count(";") >= first.count(",") else ","

        reader = csv.reader(io.StringIO("\n".join(lines)), delimiter=sep)
        all_rows = [[cell.strip() for cell in row] for row in reader if any(c.strip() for c in row)]
        if not all_rows:
            return sep, [], []
        return sep, all_rows[0], all_rows[1:]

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
        req_keys = ("date_col", "description_col", "amount_col")

        if not all(mapping.get(k) for k in req_keys):
            _, headers, body = self._sniff_rows(text, mapping.get("delimiter"))
            raise MappingRequiredError(headers=headers, sample_rows=body[:5])

        sep, headers, body = self._sniff_rows(text, mapping.get("delimiter"))
        if not headers:
            return []

        try:
            d_idx = headers.index(mapping["date_col"])
            desc_idx = headers.index(mapping["description_col"])
            amt_idx = headers.index(mapping["amount_col"])
        except ValueError as exc:
            raise MappingRequiredError(headers=headers, sample_rows=body[:5]) from exc

        num_fmt = str(mapping.get("number_format") or "BR").upper()
        results: list[ParsedTransaction] = []

        for row in body:
            if len(row) <= max(d_idx, desc_idx, amt_idx):
                continue
            raw_date = row[d_idx].strip()
            raw_desc = row[desc_idx].strip()
            raw_amt = row[amt_idx].strip()
            if not raw_date or not raw_desc:
                continue

            occurred = parse_date_flex(raw_date)
            amount = parse_number(raw_amt, fmt=num_fmt)
            ext_id = compute_external_hash(user_id, account_id, occurred, amount, raw_desc)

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
