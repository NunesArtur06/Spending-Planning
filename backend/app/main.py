from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.db.seed import ensure_user_seeded
from app.db.session import get_engine, get_session_factory
from app.models.domain import Base


def create_app() -> FastAPI:
    settings = get_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        engine = get_engine()
        Base.metadata.create_all(bind=engine)
        if settings.app_mode == "local":
            factory = get_session_factory()
            with factory() as db:
                ensure_user_seeded(db)
        yield

    application = FastAPI(
        title=settings.app_name,
        version=settings.app_version,
        lifespan=lifespan,
    )

    application.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origin_list,
        allow_credentials=True,
        allow_methods=["*"],
        allow_headers=["*"],
    )

    @application.get("/health", tags=["health"])
    def health_check() -> dict[str, str]:
        return {
            "status": "ok",
            "mode": settings.app_mode,
            "version": settings.app_version,
        }

    application.include_router(api_router)
    return application


app = create_app()
