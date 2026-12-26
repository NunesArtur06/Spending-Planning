"""Exportação em planilha (CSV ou XLSX): transações com os filtros da tela e tabelas já montadas pelo site."""

import re
from typing import Any, Literal

from fastapi import APIRouter, Depends, HTTPException, Response
from pydantic import BaseModel, Field
from sqlalchemy.orm import Session

from app.api.deps import get_user
from app.db.session import get_db
from app.models.domain import User
from app.services import sheets
from app.services.store import load_state
from app.services.transactions_export import COLUNAS, file_name, filter_transactions, rows_for

router = APIRouter(tags=["exportação"])

Formato = Literal["csv", "xlsx"]


class TxExportIn(BaseModel):
    formato: Formato = "xlsx"
    filtros: dict[str, Any] = {}
    ordem: dict[str, Any] = {}


class Coluna(BaseModel):
    nome: str = Field(min_length=1, max_length=80)
    tipo: Literal["texto", "numero", "data", "inteiro"] = "texto"


class TableExportIn(BaseModel):
    formato: Formato = "xlsx"
    nome: str = Field(default="tabela", max_length=80)
    titulo: str = Field(default="", max_length=120)
    meta: list[tuple[str, str]] = Field(default=[], max_length=20)
    colunas: list[Coluna] = Field(min_length=1, max_length=40)
    linhas: list[list[Any]] = Field(default=[], max_length=100_000)


def _file(content: bytes, formato: str, name: str) -> Response:
    safe = re.sub(r"[^\w.\-]+", "_", name, flags=re.ASCII).strip("_") or f"planilha.{formato}"
    return Response(content=content, media_type=sheets.MEDIA[formato],
                    headers={"Content-Disposition": f'attachment; filename="{safe}"', "X-Linhas": "0"})


@router.post("/export/transacoes")
def export_transactions(body: TxExportIn, user: User = Depends(get_user), db: Session = Depends(get_db)) -> Response:
    """Lançamentos com os mesmos filtros e a mesma ordem da tela Transações."""
    state = load_state(db, user.id)
    txs = filter_transactions(state, body.filtros, body.ordem)
    if not txs:
        raise HTTPException(status_code=422, detail="Nenhum lançamento com esses filtros: nada para exportar.")
    content = sheets.build(body.formato, COLUNAS, rows_for(state, txs), aba="Transações")
    resp = _file(content, body.formato, file_name(body.filtros, txs, body.formato))
    resp.headers["X-Linhas"] = str(len(txs))
    return resp


@router.post("/export/tabela")
def export_table(body: TableExportIn, user: User = Depends(get_user)) -> Response:
    """Tabela montada pelo site (Relatórios, Contas a pagar), com título e parâmetros no topo."""
    cols = [sheets.Col(c.nome, c.tipo) for c in body.colunas]
    meta = ([("Relatório", body.titulo)] if body.titulo else []) + [(k, v) for k, v in body.meta]
    content = sheets.build(body.formato, cols, body.linhas, meta, aba=body.titulo or "Dados")
    resp = _file(content, body.formato, f"{body.nome}.{body.formato}")
    resp.headers["X-Linhas"] = str(len(body.linhas))
    return resp
