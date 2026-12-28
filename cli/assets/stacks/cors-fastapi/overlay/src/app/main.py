from fastapi import APIRouter, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import auth_setup, health, items, observability, storage_setup
from app.config import get_settings
from app.errors import register_error_handlers__PY_EVENTS_IMPORT__


def create_app() -> FastAPI:
    app = FastAPI(title="__PROJECT_NAME__", docs_url="/api/docs", openapi_url="/api/openapi.json")
    register_error_handlers(app)
    origins = get_settings().allowed_origins
    if origins:
        app.add_middleware(
            CORSMiddleware, allow_origins=origins, allow_methods=["*"], allow_headers=["*"]
        )
    api = APIRouter(prefix="/api")
    api.include_router(health.router)
    auth_setup.register(api)
    api.include_router(items.router, dependencies=auth_setup.protected())
    storage_setup.register(api)__PY_EVENTS_ROUTE__
    app.include_router(api)
    return app


# Before the application is built, so error reporting can hook into it.
observability.init()
app = create_app()
