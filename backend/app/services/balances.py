from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.models.domain import Account, Transaction


def recalculate_balances(db: Session, user_id: str, account_ids: set[str] | None = None) -> None:
    """current_balance = opening_balance + soma dos lançamentos. Fonte única de verdade para o saldo."""
    stmt = select(Account).where(Account.user_id == user_id)
    if account_ids:
        stmt = stmt.where(Account.id.in_(account_ids))
    accounts = db.scalars(stmt).all()
    if not accounts:
        return
    sums = dict(
        db.execute(
            select(Transaction.account_id, func.coalesce(func.sum(Transaction.amount), 0.0))
            .where(Transaction.account_id.in_([a.id for a in accounts]))
            .group_by(Transaction.account_id)
        ).all()
    )
    for acc in accounts:
        acc.current_balance = round(float(acc.opening_balance or 0.0) + float(sums.get(acc.id, 0.0)), 2)
