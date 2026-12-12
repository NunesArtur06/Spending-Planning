import io
import re

from ofxparse import OfxParser

from app.services.parsers.base import (
    OccurrenceCounter,
    ParsedTransaction,
    StatementParseError,
    StatementParser,
    clean_description,
    kind_from_amount,
)


def _normalize_ofx_bytes(raw: bytes) -> bytes:
    """
    Bancos brasileiros geram OFX com BOM, espaços antes do cabeçalho, linhas em branco
    ou cabeçalho em linha única. O ofxparse é estrito com isso, então limpamos antes.
    """
    data = raw.lstrip(b"\xef\xbb\xbf").lstrip()
    head_end = data.find(b"<")
    if head_end <= 0:
        return data
    header, body = data[:head_end], data[head_end:]
    pairs = re.findall(rb"([A-Z]+):([^\s]+)", header)
    if not pairs:
        return body
    clean_header = b"\r\n".join(k + b":" + v for k, v in pairs)
    return clean_header + b"\r\n\r\n" + body


class UniversalOfxParser(StatementParser):
    """OFX/QFX via ofxparse (FITID, DTPOSTED, TRNAMT, MEMO). FITID vira external_id nativo."""

    def parse(
        self,
        raw_bytes: bytes,
        *,
        user_id: str,
        account_id: str,
        filename: str,
        custom_mapping: dict | None = None,
    ) -> list[ParsedTransaction]:
        try:
            ofx = OfxParser.parse(io.BytesIO(_normalize_ofx_bytes(raw_bytes)))
        except Exception as exc:  # ofxparse levanta tipos variados
            raise StatementParseError(f"arquivo OFX inválido ou corrompido ({type(exc).__name__}).") from exc

        accounts = list(getattr(ofx, "accounts", None) or [])
        if not accounts and getattr(ofx, "account", None):
            accounts = [ofx.account]

        counter = OccurrenceCounter()
        results: list[ParsedTransaction] = []
        seen_fitids: set[str] = set()
        for acc in accounts:
            statement = getattr(acc, "statement", None)
            if statement is None:
                continue
            for tx in getattr(statement, "transactions", []):
                dt = tx.date.date() if hasattr(tx.date, "date") else tx.date
                amount = round(float(tx.amount), 2)
                memo = str(getattr(tx, "memo", "") or "").strip()
                payee = str(getattr(tx, "payee", "") or "").strip()
                raw_desc = memo or payee or "Movimento OFX"
                if payee and memo and payee.lower() not in memo.lower():
                    raw_desc = f"{payee} — {memo}"
                fitid = str(getattr(tx, "id", "") or "").strip()
                # Alguns bancos repetem FITID dentro do mesmo arquivo; nesse caso caímos no hash.
                if fitid and fitid not in seen_fitids:
                    seen_fitids.add(fitid)
                    ext_id = f"ofx:{account_id[:8]}:{fitid}"
                else:
                    ext_id = counter.external_id(user_id, account_id, dt, amount, raw_desc)

                results.append(
                    ParsedTransaction(
                        external_id=ext_id,
                        occurred_at=dt,
                        amount=amount,
                        raw_description=raw_desc,
                        clean_description=clean_description(raw_desc),
                        suggested_kind=kind_from_amount(amount),
                        source_file=filename,
                    )
                )
        return results
