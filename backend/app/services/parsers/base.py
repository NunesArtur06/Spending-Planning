from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import date, datetime
import hashlib
import re
import unicodedata

import chardet


class MappingRequiredError(Exception):
    """Raised when a generic CSV requires explicit column mapping from the user."""

    def __init__(self, headers: list[str], sample_rows: list[list[str]]) -> None:
        super().__init__("CSV column mapping is required for this account.")
        self.headers = headers
        self.sample_rows = sample_rows


@dataclass
class ParsedTransaction:
    external_id: str
    occurred_at: date
    amount: float
    raw_description: str
    clean_description: str
    suggested_kind: str  # income | expense | internal_transfer | investment | split_reimbursement
    source_file: str
    raw_category: str | None = None


def decode_bytes(raw: bytes) -> str:
    if raw.startswith(b"\xef\xbb\xbf"):
        return raw.decode("utf-8-sig")
    detected = chardet.detect(raw)
    encoding = detected.get("encoding") or "utf-8"
    try:
        return raw.decode(encoding)
    except (UnicodeDecodeError, LookupError):
        return raw.decode("latin-1", errors="replace")


def normalize_text(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text)
    ascii_str = "".join(c for c in nfkd if not unicodedata.combining(c))
    return re.sub(r"\s+", " ", ascii_str).strip().lower()


def clean_description(raw: str) -> str:
    cleaned = re.sub(r"\s+", " ", raw or "").strip()
    return cleaned or "Lançamento sem descrição"


def compute_external_hash(
    user_id: str,
    account_id: str,
    occurred_at: date,
    amount: float,
    raw_description: str,
) -> str:
    payload = f"{user_id}|{account_id}|{occurred_at.isoformat()}|{amount:.2f}|{raw_description.strip()}"
    return "sha256:" + hashlib.sha256(payload.encode("utf-8")).hexdigest()[:32]


def parse_date_flex(value: str) -> date:
    s = str(value or "").strip()
    for fmt in ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%Y/%m/%d"):
        try:
            return datetime.strptime(s[:10], fmt).date()
        except ValueError:
            continue
    raise ValueError(f"Unrecognized date format: '{s}'")


def parse_number(value: str, fmt: str = "BR") -> float:
    s = str(value or "").strip()
    # Handle Banco do Brasil double-dash negative '--16.00'
    if s.startswith("--"):
        s = "-" + s[2:]
    s = re.sub(r"[^\d,.\-]", "", s)
    if not s or s == "-":
        return 0.0
    if fmt.upper() == "BR":
        # If both '.' and ',' exist, '.' is thousand sep and ',' is decimal
        if "," in s and "." in s:
            s = s.replace(".", "").replace(",", ".")
        elif "," in s:
            s = s.replace(",", ".")
    else:
        if "," in s and "." in s:
            s = s.replace(",", "")
        elif "," in s and "." not in s:
            # Ambiguous US string without dot: treat ',' as thousand separator unless 2 trailing digits
            parts = s.split(",")
            if len(parts[-1]) == 2:
                s = ".".join(["".join(parts[:-1]), parts[-1]])
            else:
                s = s.replace(",", "")
    return round(float(s), 2)


class StatementParser(ABC):
    @abstractmethod
    def parse(
        self,
        raw_bytes: bytes,
        *,
        user_id: str,
        account_id: str,
        filename: str,
        custom_mapping: dict | None = None,
    ) -> list[ParsedTransaction]: ...
