import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request, status
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
from fastapi.staticfiles import StaticFiles

from app.api.v1.router import api_router
from app.core.config import get_settings
from app.db.migrations import run_migrations
from app.db.seed import ensure_user_seeded
from app.db.session import get_session_factory
from app.services.parsers import StatementParseError
from app.services.store import StoreError

logger = logging.getLogger("finance")


def create_app() -> FastAPI:
    settings = get_settings()
    settings.validate_for_runtime()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        run_migrations()
        if settings.app_mode == "local":
            with get_session_factory()() as db:
                ensure_user_seeded(db)
        yield

    application = FastAPI(title=settings.app_name, version=settings.app_version, lifespan=lifespan)

    if settings.cors_origin_list:
        application.add_middleware(
            CORSMiddleware,
            allow_origins=settings.cors_origin_list,
            allow_credentials=True,
            allow_methods=["*"],
            allow_headers=["*"],
            expose_headers=["Content-Disposition"],
        )

    @application.middleware("http")
    async def no_stale_cache(request: Request, call_next):
        response = await call_next(request)
        # Dados nunca vão para cache; o site é revalidado a cada carga para pegar a versão nova.
        is_api = request.url.path.startswith("/api/")
        response.headers.setdefault("Cache-Control", "no-store" if is_api else "no-cache")
        return response

    @application.exception_handler(StatementParseError)
    async def parse_error_handler(_: Request, exc: StatementParseError) -> JSONResponse:
        return JSONResponse(status_code=422, content={"detail": exc.message})

    @application.exception_handler(StoreError)
    async def store_error_handler(_: Request, exc: StoreError) -> JSONResponse:
        return JSONResponse(status_code=422, content={"detail": str(exc)})

    @application.exception_handler(Exception)
    async def unhandled_error_handler(request: Request, exc: Exception) -> JSONResponse:
        logger.exception("Erro não tratado em %s %s", request.method, request.url.path)
        return JSONResponse(
            status_code=status.HTTP_500_INTERNAL_SERVER_ERROR,
            content={"detail": "Erro interno inesperado. Veja o log do backend."},
        )

    @application.get("/health", tags=["health"])
    def health_check() -> dict[str, str]:
        return {"status": "ok", "mode": settings.app_mode, "version": settings.app_version}

    application.include_router(api_router)

    web_dir = settings.resolved_web_dir
    if (web_dir / "index.html").is_file():
        application.mount("/", StaticFiles(directory=web_dir, html=True), name="web")
    else:
        logger.warning("Pasta do site não encontrada em %s; só a API será servida.", web_dir)
    return application


app = create_app()
