"""document store for the web app

Substitui as tabelas do modelo antigo (contas, transações, regras, alocações de salário)
pelo armazenamento de registros JSON usado pelo site em web/. A tabela de usuários continua.

Revision ID: 0002
Revises: 0001
Create Date: 2026-12-15 10:00:00
"""
from typing import Sequence, Union

import sqlalchemy as sa
from alembic import op

revision: str = "0002"
down_revision: Union[str, None] = "0001"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None

OLD_TABLES = [
    "paycheck_run_items",
    "paycheck_runs",
    "transactions",
    "paycheck_allocations",
    "goals",
    "categorization_rules",
    "categories",
    "accounts",
]


def upgrade() -> None:
    for name in OLD_TABLES:
        op.drop_table(name)

    op.create_table(
        "records",
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("kind", sa.String(length=32), nullable=False),
        sa.Column("id", sa.String(length=160), nullable=False),
        sa.Column("data", sa.Text(), nullable=False),
        sa.Column("seq", sa.Integer(), nullable=False, server_default="0"),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("user_id", "kind", "id"),
    )
    op.create_table(
        "files",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("user_id", sa.String(length=36), nullable=False),
        sa.Column("name", sa.String(length=255), nullable=False),
        sa.Column("content_type", sa.String(length=120), nullable=False),
        sa.Column("size", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["user_id"], ["users.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    with op.batch_alter_table("files", schema=None) as batch_op:
        batch_op.create_index(batch_op.f("ix_files_user_id"), ["user_id"], unique=False)


def downgrade() -> None:
    raise NotImplementedError(
        "Não há volta automática para o modelo antigo. Exporte um backup JSON pelo app e recrie o banco."
    )
