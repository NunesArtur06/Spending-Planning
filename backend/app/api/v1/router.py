from fastapi import APIRouter

from app.api.v1 import files, imports, state

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(state.router)
api_router.include_router(files.router)
api_router.include_router(imports.router)
