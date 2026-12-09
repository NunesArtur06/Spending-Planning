import re
from dataclasses import dataclass

from app.models.domain import User
from app.services.parsers.base import ParsedTransaction, normalize_text


LIQUIDITY_KEYWORDS = (
    "aplicacao rdb",
    "resgate rdb",
    "aplicacao cdb",
    "resgate cdb",
    "aplicacao fundo",
    "resgate fundo",
    "caixinha",
    "guardado rdb",
    "resgate poupanca",
    "aplicacao poupanca",
)

INVOICE_KEYWORDS = (
    "pagamento de fatura",
    "pagamento fatura",
    "pgto fatura",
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
)


@dataclass
class ReconcilerService:
    """
    Classifies internal transfers before persistence:
    - Same-ownership transfers (matching user's full_name or cpf_partial)
    - Internal liquidity movements (RDB, CDB, funds, Caixinha)
    - Credit card bill payments (Pagamento de fatura)
    """

    def is_internal_transfer(self, tx: ParsedTransaction, user: User) -> bool:
        desc_norm = normalize_text(tx.raw_description)

        if any(kw in desc_norm for kw in LIQUIDITY_KEYWORDS):
            return True

        if any(kw in desc_norm for kw in INVOICE_KEYWORDS):
            return True

        if any(kw in desc_norm for kw in OWN_TRANSFER_KEYWORDS):
            return True

        # Match partial CPF digits (e.g. '***.456.789-**' -> '456789')
        if user.cpf_partial:
            cpf_digits = re.sub(r"\D", "", user.cpf_partial)
            desc_digits = re.sub(r"\D", "", tx.raw_description)
            if len(cpf_digits) >= 5 and cpf_digits in desc_digits:
                return True

        # Match user's full name inside transfer descriptions
        if user.full_name:
            name_norm = normalize_text(user.full_name)
            tokens = [t for t in name_norm.split() if len(t) > 2]
            is_transfer_ctx = any(k in desc_norm for k in ("pix", "transf", "ted", "doc", "enviado", "recebido"))
            if len(name_norm) >= 5 and name_norm in desc_norm:
                return True
            if is_transfer_ctx and len(tokens) >= 2 and all(tok in desc_norm for tok in tokens):
                return True

        return False

    def apply(self, items: list[ParsedTransaction], user: User) -> list[ParsedTransaction]:
        for item in items:
            if self.is_internal_transfer(item, user):
                item.suggested_kind = "internal_transfer"
        return items
