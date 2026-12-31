from fastapi import APIRouter

from app.api.v1 import auth, exports, feedback, files, imports, rules, series, state

api_router = APIRouter(prefix="/api/v1")
api_router.include_router(auth.router)
api_router.include_router(feedback.router)
api_router.include_router(state.router)
api_router.include_router(files.router)
api_router.include_router(imports.router)
api_router.include_router(exports.router)
api_router.include_router(rules.router)
api_router.include_router(series.router)
