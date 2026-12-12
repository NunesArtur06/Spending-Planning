from app.services.parsers.base import (
    OccurrenceCounter,
    ParsedTransaction,
    StatementParseError,
    StatementParser,
    clean_description,
    decode_bytes,
    find_column,
    kind_from_amount,
    normalize_text,
    parse_date_flex,
    parse_number,
    read_csv_rows,
)

SKIP_DESCRIPTIONS = {"saldo anterior", "saldo do dia", "s a l d o", "saldo", "saldo atual", "saldo final"}


class BancoDoBrasilCsvParser(StatementParser):
    """
    Extrato CSV do Banco do Brasil. Aceita os dois layouts conhecidos:
    - Antigo: "Data";"Dependencia Origem";"Histórico";"Data do Balancete";"Número do documento";"Valor"
      ou Descrição;Valor;Data;...;Descrição Complementar — separador ';' e negativos como '--16.00'.
    - Novo:   "Data","Lançamento","Detalhes","N° documento","Valor","Tipo Lançamento" (Entrada/Saída).
    Linhas de saldo são ignoradas.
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
        headers, rows = read_csv_rows(decode_bytes(raw_bytes))
        if not headers:
            return []

        date_idx = find_column(headers, "data", "data lancamento", "data movimento")
        desc_idx = find_column(headers, "lancamento", "historico", "descricao")
        val_idx = find_column(headers, "valor", "valor (r$)")
        comp_idx = find_column(headers, "detalhes", "descricao complementar")
        cat_idx = find_column(headers, "categoria")
        type_idx = find_column(headers, "tipo lancamento", "tipo")
        if date_idx is None or desc_idx is None or val_idx is None:
            raise StatementParseError(
                "não parece um extrato do Banco do Brasil (faltam as colunas Data, Histórico/Lançamento ou Valor)."
            )

        counter = OccurrenceCounter()
        results: list[ParsedTransaction] = []
        for line_no, row in enumerate(rows, start=2):
            if len(row) <= max(date_idx, desc_idx, val_idx):
                continue
            raw_date = row[date_idx]
            raw_desc = row[desc_idx]
            if not raw_date or not raw_desc or normalize_text(raw_date) == "data":
                continue
            if normalize_text(raw_desc) in SKIP_DESCRIPTIONS:
                continue

            try:
                occurred = parse_date_flex(raw_date)
                raw_val = row[val_idx]
                fmt = "US" if ("." in raw_val and "," not in raw_val) else "BR"
                amount = parse_number(raw_val, fmt=fmt)
            except StatementParseError as exc:
                raise StatementParseError(exc.message, row=line_no) from exc

            if type_idx is not None and len(row) > type_idx:
                tipo = normalize_text(row[type_idx])
                if tipo.startswith("saida") and amount > 0:
                    amount = -amount
                elif tipo.startswith("entrada") and amount < 0:
                    amount = -amount

            comp = row[comp_idx] if comp_idx is not None and len(row) > comp_idx else ""
            full_raw = f"{raw_desc} — {comp}" if comp else raw_desc
            raw_cat = row[cat_idx] if cat_idx is not None and len(row) > cat_idx else None

            results.append(
                ParsedTransaction(
                    external_id=counter.external_id(user_id, account_id, occurred, amount, full_raw),
                    occurred_at=occurred,
                    amount=amount,
                    raw_description=full_raw,
                    clean_description=clean_description(full_raw),
                    suggested_kind=kind_from_amount(amount),
                    source_file=filename,
                    raw_category=raw_cat or None,
                )
            )
        return results
