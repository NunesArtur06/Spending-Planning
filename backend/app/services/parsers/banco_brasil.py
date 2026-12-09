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


class BancoDoBrasilCsvParser(StatementParser):
    """
    Parses Banco do Brasil CSV exports:
    - Separator ';'
    - Double-dash negative amounts ('--16.00' or '-16,00')
    - Dates DD/MM/YYYY
    - Columns: Descrição;Valor;Data;...;Descrição Complementar;Categoria;Sub-Categoria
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
            sep=";",
            dtype=str,
            keep_default_na=False,
        )

        col_map = {normalize_text(c): c for c in df.columns}
        desc_col = col_map.get("descricao") or col_map.get("historico") or df.columns[0]
        val_col = col_map.get("valor") or df.columns[1]
        date_col = col_map.get("data") or df.columns[2]
        comp_col = col_map.get("descricao complementar")
        cat_col = col_map.get("categoria")

        results: list[ParsedTransaction] = []
        for _, row in df.iterrows():
            raw_date = str(row[date_col]).strip()
            raw_desc = str(row[desc_col]).strip()
            if not raw_date or not raw_desc or raw_date.lower() == "data":
                continue

            # Skip balance summary lines commonly present in BB exports
            if normalize_text(raw_desc) in {"saldo anterior", "saldo do dia", "s a l d o"}:
                continue

            occurred = parse_date_flex(raw_date)
            raw_val = str(row[val_col]).strip()
            # BB uses '--16.00' with dot decimal or BR comma decimal
            fmt = "US" if ("." in raw_val and "," not in raw_val) else "BR"
            amount = parse_number(raw_val, fmt=fmt)

            comp = str(row[comp_col]).strip() if comp_col else ""
            full_raw = f"{raw_desc} — {comp}".strip(" —") if comp else raw_desc
            raw_cat = str(row[cat_col]).strip() if cat_col else None
            ext_id = compute_external_hash(user_id, account_id, occurred, amount, full_raw)

            results.append(
                ParsedTransaction(
                    external_id=ext_id,
                    occurred_at=occurred,
                    amount=amount,
                    raw_description=full_raw,
                    clean_description=clean_description(full_raw),
                    suggested_kind="income" if amount > 0 else "expense",
                    source_file=filename,
                    raw_category=raw_cat or None,
                )
            )
        return results
