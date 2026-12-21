import csv
import hashlib
import io
import re
import unicodedata
from abc import ABC, abstractmethod
from dataclasses import dataclass
from datetime import date, datetime

import chardet


class StatementParseError(Exception):
    """Arquivo reconhecido mas com conteúdo inválido. Mensagem em PT, pensada para o usuário."""

    def __init__(self, message: str, *, row: int | None = None) -> None:
        self.row = row
        self.message = f"Linha {row}: {message}" if row is not None else message
        super().__init__(self.message)


@dataclass
class ParsedTransaction:
    external_id: str
    occurred_at: date
    amount: float
    raw_description: str
    raw_category: str | None = None


def decode_bytes(raw: bytes) -> str:
    if raw.startswith(b"\xef\xbb\xbf"):
        return raw.decode("utf-8-sig")
    # Excel salva "CSV Unicode" em UTF-16 (com BOM, ou sem BOM e com um byte nulo a cada caractere)
    if raw.startswith((b"\xff\xfe", b"\xfe\xff")):
        return raw.decode("utf-16")
    head = raw[:4000]
    if len(head) >= 4 and head.count(b"\x00") > len(head) // 4:
        return raw.decode("utf-16-le" if head[1:2] == b"\x00" else "utf-16-be", errors="replace")
    try:
        return raw.decode("utf-8")
    except UnicodeDecodeError:
        pass
    detected = chardet.detect(raw[:65536])
    encoding = detected.get("encoding") or "latin-1"
    try:
        return raw.decode(encoding)
    except (UnicodeDecodeError, LookupError):
        return raw.decode("latin-1", errors="replace")


def normalize_text(text: str) -> str:
    nfkd = unicodedata.normalize("NFKD", text or "")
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
    occurrence: int = 0,
) -> str:
    payload = f"{user_id}|{account_id}|{occurred_at.isoformat()}|{amount:.2f}|{normalize_text(raw_description)}"
    if occurrence:
        payload += f"|#{occurrence}"
    return "sha256:" + hashlib.sha256(payload.encode("utf-8")).hexdigest()[:32]


class OccurrenceCounter:
    """
    Gera hashes distintos para lançamentos idênticos no mesmo arquivo
    (ex.: dois cafés de R$ 5,00 no mesmo dia). A n-ésima ocorrência recebe o sufixo #n,
    então reimportar o mesmo arquivo continua gerando os mesmos IDs.
    """

    def __init__(self) -> None:
        self._seen: dict[tuple, int] = {}

    def external_id(self, user_id: str, account_id: str, occurred_at: date, amount: float, raw_description: str) -> str:
        key = (occurred_at, round(amount, 2), normalize_text(raw_description))
        n = self._seen.get(key, 0)
        self._seen[key] = n + 1
        return compute_external_hash(user_id, account_id, occurred_at, amount, raw_description, n)


_DATE_FORMATS = ("%d/%m/%Y", "%Y-%m-%d", "%d-%m-%Y", "%Y/%m/%d", "%d/%m/%y", "%d.%m.%Y")


def parse_date_flex(value: str) -> date:
    s = str(value or "").strip()
    for fmt in _DATE_FORMATS:
        try:
            return datetime.strptime(s[:10], fmt).date()
        except ValueError:
            continue
    raise StatementParseError(f"data em formato desconhecido: '{s}'")


def parse_number(value: str, fmt: str = "BR") -> float:
    s = str(value or "").strip().replace("\u2212", "-").replace("\u2013", "-").replace("\xa0", " ")
    # Texto sem nenhum algarismo ("abc", "N/A", "—") não é valor: sem isto a linha virava um lançamento de R$ 0,00.
    # Célula vazia ou só com traço continua valendo zero (débito/crédito costumam vir com um dos lados em branco).
    if re.fullmatch(r"[\s\-\u2014]*", s):
        return 0.0  # vazio, ou só um traço no lugar do valor ("-", "—")
    if not re.search(r"\d", s):
        raise StatementParseError(f"valor inválido: '{s}'")
    negative = False
    # Sinal no fim ("50,00-"), comum em extratos exportados de sistemas antigos
    if re.fullmatch(r".*\d\s*-", s) and not s.startswith("-"):
        s = s.rstrip(" -")
        negative = True
    # Banco do Brasil: '--16.00'; alguns bancos usam parênteses ou sufixo 'D' para débito.
    if s.startswith("--"):
        s = s[2:]
        negative = True
    if s.startswith("(") and s.endswith(")"):
        s = s[1:-1]
        negative = True
    if re.search(r"\s?[dD]$", s):
        s = re.sub(r"\s?[dD]$", "", s)
        negative = True
    s = re.sub(r"\s?[cC]$", "", s)
    s = re.sub(r"[^\d,.\-]", "", s)
    if s.startswith("-"):
        negative = not negative if s.count("-") == 1 else True
        s = s.replace("-", "")
    if not s:
        return 0.0
    if fmt.upper() == "BR":
        if "," in s:
            s = s.replace(".", "").replace(",", ".")
    else:
        if "," in s and "." in s:
            s = s.replace(",", "")
        elif "," in s:
            parts = s.split(",")
            s = ".".join(["".join(parts[:-1]), parts[-1]]) if len(parts[-1]) == 2 else s.replace(",", "")
    try:
        number = round(float(s), 2)
    except ValueError as exc:
        raise StatementParseError(f"valor numérico inválido: '{value}'") from exc
    return -number if negative else number


def sniff_delimiter(text: str) -> str:
    first = next((ln for ln in text.splitlines() if ln.strip()), "")
    counts = {sep: first.count(sep) for sep in (";", ",", "\t")}
    return max(counts, key=counts.get) if any(counts.values()) else ","


def read_csv_rows(text: str, delimiter: str | None = None) -> tuple[list[str], list[list[str]]]:
    """Lê CSV tolerante (sem pandas), retorna (cabeçalho, linhas) ignorando linhas vazias."""
    sep = delimiter or sniff_delimiter(text)
    reader = csv.reader(io.StringIO(text), delimiter=sep)
    rows = [[cell.strip() for cell in row] for row in reader if any(c.strip() for c in row)]
    if not rows:
        return [], []
    return rows[0], rows[1:]


def find_column(headers: list[str], *aliases: str) -> int | None:
    norm = [normalize_text(h) for h in headers]
    for alias in aliases:
        if alias in norm:
            return norm.index(alias)
    return None


class StatementParser(ABC):
    @abstractmethod
    def parse(
        self,
        raw_bytes: bytes,
        *,
        user_id: str,
        account_id: str,
    ) -> list[ParsedTransaction]: ...
