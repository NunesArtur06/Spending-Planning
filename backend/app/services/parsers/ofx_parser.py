import io
from ofxparse import OfxParser

from app.services.parsers.base import (
    ParsedTransaction,
    StatementParser,
    clean_description,
    compute_external_hash,
    decode_bytes,
)


class UniversalOfxParser(StatementParser):
    """Parses OFX/QFX bank statements via ofxparse (FITID, DTPOSTED, TRNAMT, MEMO)."""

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
        ofx = OfxParser.parse(io.BytesIO(text.encode("utf-8")))

        results: list[ParsedTransaction] = []
        accounts = ofx.accounts if hasattr(ofx, "accounts") and ofx.accounts else ([ofx.account] if getattr(ofx, "account", None) else [])

        for acc in accounts:
            statement = getattr(acc, "statement", None)
            if statement is None:
                continue
            for tx in getattr(statement, "transactions", []):
                dt = tx.date.date() if hasattr(tx.date, "date") else tx.date
                amount = round(float(tx.amount), 2)
                raw_desc = str(getattr(tx, "memo", "") or getattr(tx, "payee", "") or "Movimento OFX").strip()
                fitid = str(getattr(tx, "id", "") or "").strip()
                ext_id = fitid or compute_external_hash(user_id, account_id, dt, amount, raw_desc)

                results.append(
                    ParsedTransaction(
                        external_id=ext_id,
                        occurred_at=dt,
                        amount=amount,
                        raw_description=raw_desc,
                        clean_description=clean_description(raw_desc),
                        suggested_kind="income" if amount > 0 else "expense",
                        source_file=filename,
                    )
                )
        return results
