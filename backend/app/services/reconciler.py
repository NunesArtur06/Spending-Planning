import re
from dataclasses import dataclass
from datetime import timedelta

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models.domain import Transaction, User
from app.services.parsers.base import ParsedTransaction, normalize_text

LIQUIDITY_KEYWORDS = (
    "aplicacao rdb",
    "resgate rdb",
    "aplicacao cdb",
    "resgate cdb",
    "aplicacao fundo",
    "resgate fundo",
    "aplicacao automatica",
    "resgate automatico",
    "bb rende facil",
    "caixinha",
    "guardado rdb",
    "dinheiro guardado",
    "dinheiro resgatado",
    "resgate poupanca",
    "aplicacao poupanca",
)

INVOICE_KEYWORDS = (
    "pagamento de fatura",
    "pagamento fatura",
    "pagamento recebido",
    "pgto fatura",
    "pagto fatura",
    "fatura cartao",
    "fatura nubank",
    "transf. fatura",
    "transferencia fatura",
)

OWN_TRANSFER_KEYWORDS = (
    "mesma titularidade",
    "transf. entre contas",
    "transferencia entre contas",
    "transf. conta giro",
    "transferencia entre contas proprias",
)

TRANSFER_CONTEXT = ("pix", "transf", "ted", "doc", "enviado", "enviada", "recebido", "recebida")

# Janela para casar a saída de uma conta com a entrada em outra (PIX cai no mesmo dia, TED/DOC até D+2).
PAIRING_WINDOW_DAYS = 3


@dataclass
class ReconcilerService:
    """
    Detecta movimentações que não são receita nem gasto real:
    - Transferências entre contas de mesma titularidade (nome completo ou CPF parcial do usuário)
    - Liquidez interna (RDB, CDB, fundos, Caixinha, poupança)
    - Pagamento de fatura de cartão
    - Pares saída/entrada de mesmo valor entre duas contas do usuário (pair_cross_account)
    """

    def is_internal_transfer(self, tx: ParsedTransaction, user: User) -> bool:
        desc_norm = normalize_text(tx.raw_description)

        if any(kw in desc_norm for kw in LIQUIDITY_KEYWORDS + INVOICE_KEYWORDS + OWN_TRANSFER_KEYWORDS):
            return True

        is_transfer_ctx = any(k in desc_norm for k in TRANSFER_CONTEXT)

        if user.cpf_partial:
            cpf_digits = re.sub(r"\D", "", user.cpf_partial)
            desc_digits = re.sub(r"\D", "", tx.raw_description)
            if len(cpf_digits) >= 5 and cpf_digits in desc_digits:
                return True

        if user.full_name and is_transfer_ctx:
            name_norm = normalize_text(user.full_name)
            if name_norm in {"usuario local", ""}:
                return False
            tokens = [t for t in name_norm.split() if len(t) > 2]
            if len(name_norm) >= 5 and name_norm in desc_norm:
                return True
            if len(tokens) >= 2 and all(tok in desc_norm for tok in tokens):
                return True

        return False

    def apply(self, items: list[ParsedTransaction], user: User) -> list[ParsedTransaction]:
        for item in items:
            if item.suggested_kind != "internal_transfer" and self.is_internal_transfer(item, user):
                item.suggested_kind = "internal_transfer"
        return items

    def pair_cross_account(self, db: Session, user_id: str, candidates: list[Transaction]) -> int:
        """
        Para cada lançamento novo, procura em OUTRA conta do usuário um lançamento de sinal oposto
        e mesmo valor dentro da janela. Os dois viram internal_transfer e ficam vinculados.
        Não mexe em lançamentos editados à mão. Retorna quantos pares foram formados.
        """
        paired = 0
        for tx in candidates:
            if tx.linked_transaction_id or tx.is_manual or abs(tx.amount) < 0.01:
                continue
            if tx.kind not in {"income", "expense", "internal_transfer"}:
                continue
            window_start = tx.occurred_at - timedelta(days=PAIRING_WINDOW_DAYS)
            window_end = tx.occurred_at + timedelta(days=PAIRING_WINDOW_DAYS)
            match = db.scalars(
                select(Transaction)
                .where(
                    Transaction.user_id == user_id,
                    Transaction.account_id != tx.account_id,
                    Transaction.id != tx.id,
                    Transaction.linked_transaction_id.is_(None),
                    Transaction.is_manual.is_(False),
                    Transaction.occurred_at >= window_start,
                    Transaction.occurred_at <= window_end,
                    Transaction.amount >= -tx.amount - 0.005,
                    Transaction.amount <= -tx.amount + 0.005,
                    Transaction.kind.in_(("income", "expense", "internal_transfer")),
                )
                .order_by(Transaction.occurred_at)
            ).first()
            if match is None:
                continue
            # Só casa se ao menos um lado tem cara de transferência; evita casar compra com estorno qualquer.
            either_transfer_like = any(
                t.kind == "internal_transfer" or any(k in normalize_text(t.raw_description) for k in TRANSFER_CONTEXT)
                for t in (tx, match)
            )
            if not either_transfer_like:
                continue
            for t in (tx, match):
                t.kind = "internal_transfer"
                t.category_id = None
            tx.linked_transaction_id = match.id
            match.linked_transaction_id = tx.id
            paired += 1
        return paired
