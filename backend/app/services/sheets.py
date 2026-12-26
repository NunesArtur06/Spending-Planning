"""
Planilhas a partir de linhas já calculadas: um só lugar para gerar CSV e XLSX, usado por todas as telas.

- CSV: separador `;`, vírgula decimal, datas dd/mm/aaaa e UTF-8 com BOM, para o Excel em português abrir certo.
- XLSX: cabeçalho fixo e com filtro, datas como data e valores como número.
"""

import csv
import io
import re
from dataclasses import dataclass
from datetime import date, datetime
from typing import Any, Literal

from openpyxl import Workbook
from openpyxl.styles import Font
from openpyxl.utils import get_column_letter

ColType = Literal["texto", "numero", "data", "inteiro"]


@dataclass
class Col:
    nome: str
    tipo: ColType = "texto"


def _as_date(v: Any) -> date | None:
    if isinstance(v, date):
        return v
    if isinstance(v, str) and len(v) >= 10:
        try:
            return datetime.strptime(v[:10], "%Y-%m-%d").date()
        except ValueError:
            return None
    return None


def _as_number(v: Any) -> float | None:
    if isinstance(v, bool):
        return None
    if isinstance(v, (int, float)):
        return float(v)
    return None


def _csv_cell(v: Any, tipo: ColType) -> str:
    if v is None:
        return ""
    if tipo == "data":
        d = _as_date(v)
        return d.strftime("%d/%m/%Y") if d else str(v)
    if tipo in ("numero", "inteiro"):
        n = _as_number(v)
        if n is None:
            return str(v)
        return str(int(round(n))) if tipo == "inteiro" else f"{n:.2f}".replace(".", ",")
    return str(v)


def to_csv(cols: list[Col], rows: list[list[Any]], meta: list[tuple[str, str]] | None = None) -> bytes:
    buf = io.StringIO()
    w = csv.writer(buf, delimiter=";", lineterminator="\r\n")
    if meta:
        for k, v in meta:
            w.writerow([k, v])
        w.writerow([])
    w.writerow([c.nome for c in cols])
    for r in rows:
        w.writerow([_csv_cell(r[i] if i < len(r) else None, c.tipo) for i, c in enumerate(cols)])
    return ("\ufeff" + buf.getvalue()).encode("utf-8")


def to_xlsx(cols: list[Col], rows: list[list[Any]], meta: list[tuple[str, str]] | None = None, aba: str = "Dados") -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = (re.sub(r"[\[\]:*?/\\]", " ", aba or "").strip() or "Dados")[:31]
    bold = Font(bold=True)
    line = 1
    for k, v in meta or []:
        ws.cell(row=line, column=1, value=k).font = bold
        ws.cell(row=line, column=2, value=v)
        line += 1
    if meta:
        line += 1
    head = line
    for j, c in enumerate(cols, start=1):
        ws.cell(row=head, column=j, value=c.nome).font = bold
    widths = [len(c.nome) for c in cols]
    for i, r in enumerate(rows, start=head + 1):
        for j, c in enumerate(cols, start=1):
            v = r[j - 1] if j - 1 < len(r) else None
            cell = ws.cell(row=i, column=j)
            if v is None or v == "":
                continue
            if c.tipo == "data" and _as_date(v):
                cell.value = _as_date(v)
                cell.number_format = "DD/MM/YYYY"
                size = 10
            elif c.tipo in ("numero", "inteiro") and _as_number(v) is not None:
                cell.value = _as_number(v) if c.tipo == "numero" else int(round(_as_number(v)))
                cell.number_format = "#,##0.00" if c.tipo == "numero" else "0"
                size = len(f"{cell.value:,.2f}")
            else:
                cell.value = str(v)
                size = len(str(v))
            widths[j - 1] = max(widths[j - 1], size)
    for j, wdt in enumerate(widths, start=1):
        ws.column_dimensions[get_column_letter(j)].width = min(60, max(8, wdt + 2))
    ws.freeze_panes = ws.cell(row=head + 1, column=1)
    if cols:
        ws.auto_filter.ref = f"A{head}:{get_column_letter(len(cols))}{head + max(len(rows), 1)}"
    out = io.BytesIO()
    wb.save(out)
    return out.getvalue()


MEDIA = {"csv": "text/csv; charset=utf-8", "xlsx": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"}


def build(formato: str, cols: list[Col], rows: list[list[Any]], meta: list[tuple[str, str]] | None = None, aba: str = "Dados") -> bytes:
    if formato == "xlsx":
        return to_xlsx(cols, rows, meta, aba)
    return to_csv(cols, rows, meta)
