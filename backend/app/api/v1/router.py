from fastapi import APIRouter

from app.api.v1 import (
    accounts,
    allocations,
    categories,
    dashboard,
    export,
    goals,
    profile,
    rules,
    statements,
    transactions,
)

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(profile.router)
api_router.include_router(accounts.router)
api_router.include_router(categories.router)
api_router.include_router(statements.router)
api_router.include_router(transactions.router)
api_router.include_router(rules.router)
api_router.include_router(goals.router)
api_router.include_router(allocations.router)
api_router.include_router(dashboard.router)
api_router.include_router(export.router)
