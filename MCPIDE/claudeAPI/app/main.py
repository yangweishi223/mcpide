"""
FastAPI application — Claude API Proxy.
"""

import logging
import logging.handlers
import os
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse
from fastapi.staticfiles import StaticFiles

from .config import settings

# ---------------------------------------------------------------------------
# Logging setup
# ---------------------------------------------------------------------------
_log_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), settings.log_dir)
os.makedirs(_log_dir, exist_ok=True)

_console = logging.StreamHandler()
_console.setFormatter(logging.Formatter(
    "%(asctime)s [%(name)s] %(levelname)s: %(message)s", datefmt="%H:%M:%S",
))

_file_handler = logging.handlers.RotatingFileHandler(
    os.path.join(_log_dir, "proxy.log"),
    maxBytes=settings.log_max_bytes,
    backupCount=settings.log_backup_count,
    encoding="utf-8",
)
_file_handler.setFormatter(logging.Formatter(
    "%(asctime)s [%(name)s] %(levelname)s: %(message)s", datefmt="%Y-%m-%d %H:%M:%S",
))

logging.basicConfig(level=logging.INFO, handlers=[_console, _file_handler])
logger = logging.getLogger("claudeapi")

# ---------------------------------------------------------------------------
# Database init (lazy import to avoid circular)
# ---------------------------------------------------------------------------
from .store.database import init_db  # noqa: E402


# ---------------------------------------------------------------------------
# Lifespan
# ---------------------------------------------------------------------------
@asynccontextmanager
async def lifespan(_app: FastAPI):
    init_db()
    logger.info("=" * 50)
    logger.info("  Claude API Proxy")
    logger.info("  Listen : http://%s:%s", settings.host, settings.port)
    logger.info("  Mode   : %s", settings.default_mode)
    logger.info("  Auth   : %s", "enabled" if settings.auth_enabled else "disabled")
    if settings.default_mode == "bridge":
        logger.info("  Bridge : MCP SSE at /mcp/sse")
    logger.info("=" * 50)
    yield
    logger.info("Server shutting down.")


# ---------------------------------------------------------------------------
# App
# ---------------------------------------------------------------------------
app = FastAPI(
    title="Claude API Proxy",
    version="1.0.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Register middleware ---
from .middleware.auth import AuthMiddleware  # noqa: E402
from .middleware.logging import RequestLoggerMiddleware  # noqa: E402

app.add_middleware(RequestLoggerMiddleware)
app.add_middleware(AuthMiddleware)

# --- Register routes ---
from .routes import anthropic, openai, models, admin, bridge  # noqa: E402

app.include_router(anthropic.router)
app.include_router(openai.router)
app.include_router(models.router)
app.include_router(admin.router)
app.include_router(bridge.router)

# --- Mount MCP SSE endpoint (if bridge mode and mcp SDK available) ---
if settings.default_mode == "bridge":
    try:
        from .bridge.mcp_endpoint import get_mcp_server
        mcp_server = get_mcp_server()
        if mcp_server is not None:
            mcp_app = mcp_server.sse_app()
            app.mount("/mcp", mcp_app)
            logger.info("MCP SSE endpoint mounted at /mcp/sse")
        else:
            logger.warning("MCP SDK not available — bridge mode has no MCP endpoint")
    except Exception as e:
        logger.error("Failed to mount MCP endpoint: %s", e, exc_info=True)


@app.get("/health")
async def health():
    from .bridge import task_queue
    result = {
        "status": "ok",
        "mode": settings.default_mode,
        "auth": settings.auth_enabled,
    }
    if settings.default_mode == "bridge":
        result["agent_alive"] = task_queue.is_agent_alive()
        result["heartbeat_count"] = task_queue.heartbeat_count
        result["tasks_processed"] = task_queue.tasks_processed
    return result


# --- Serve web chat UI ---
_web_dir = os.path.join(os.path.dirname(os.path.dirname(__file__)), "web")
if os.path.isdir(_web_dir):
    @app.get("/chat")
    async def chat_page():
        return FileResponse(os.path.join(_web_dir, "chat.html"))

    app.mount("/web", StaticFiles(directory=_web_dir), name="web")
    logger.info("Chat UI available at /chat")
