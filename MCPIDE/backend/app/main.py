import asyncio
import logging
import logging.handlers
import os
import glob
from contextlib import asynccontextmanager

from fastapi import FastAPI, WebSocket, WebSocketDisconnect
from fastapi.middleware.cors import CORSMiddleware

# --- Log directory setup ---
_LOG_DIR = os.path.join(os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "..")), "logs")
os.makedirs(_LOG_DIR, exist_ok=True)

# Console handler
_console_handler = logging.StreamHandler()
_console_handler.setFormatter(logging.Formatter(
    "%(asctime)s [%(name)s] %(levelname)s: %(message)s", datefmt="%H:%M:%S"
))

# Rotating file handler — 5MB per file, keep 3 backups
_file_handler = logging.handlers.RotatingFileHandler(
    os.path.join(_LOG_DIR, "backend.log"),
    maxBytes=5 * 1024 * 1024,
    backupCount=3,
    encoding="utf-8",
)
_file_handler.setFormatter(logging.Formatter(
    "%(asctime)s [%(name)s] %(levelname)s: %(message)s", datefmt="%Y-%m-%d %H:%M:%S"
))

logging.basicConfig(
    level=logging.INFO,
    handlers=[_console_handler, _file_handler],
)
logger = logging.getLogger("mcpide")

from .core.queue_manager import qm, periodic_cleanup, stall_watchdog
from .core.task_store import init_db, get_incomplete_tasks, mark_stalled
from .core.event_hub import hub
from .adapters.mcp_adapter import mcp
from .api import tasks, workspaces, runtime, compat

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
TEMP_IMG_DIR = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", "temp_images"))


def _cleanup_temp_images():
    """服务器启动时清理上次遗留的临时图片文件。"""
    if not os.path.isdir(TEMP_IMG_DIR):
        return
    files = glob.glob(os.path.join(TEMP_IMG_DIR, "*"))
    count = 0
    for f in files:
        try:
            if os.path.isfile(f):
                os.remove(f)
                count += 1
        except Exception as e:
            logger.warning("无法删除临时图片 %s: %s", f, e)
    if count:
        logger.info("已清理 %d 个残留临时图片文件", count)


async def _periodic_health_broadcast(interval: int = 5):
    """Periodically broadcast health status via WebSocket, replacing client-side polling."""
    while True:
        await asyncio.sleep(interval)
        if hub.client_count == 0:
            continue
        health_data = {
            "status": "ok",
            "queue_depth": qm.queue().qsize(),
            "pending_tasks": len([k for k in qm.pending_tasks if k not in qm.results]),
            "completed_results": len(qm.results),
            "session_alive": qm.is_session_alive(),
            "last_heartbeat_at": qm.last_heartbeat_at,
            "heartbeat_count": qm.heartbeat_count,
            "tasks_processed": qm.tasks_processed,
            "server_started_at": qm.session_started_at,
            "workspace_path": qm.workspace_path,
            "ws_clients": hub.client_count,
        }
        await hub.broadcast("health.update", health_data)


@asynccontextmanager
async def lifespan(app: FastAPI):
    _cleanup_temp_images()
    init_db()

    from datetime import datetime, timezone as tz
    qm._queue = asyncio.Queue()
    qm.session_started_at = qm.session_started_at or datetime.now(tz.utc).isoformat()

    incomplete = get_incomplete_tasks()
    recovered_queued = 0
    recovered_stalled = 0
    for task in incomplete:
        if task["status"] == "assigned":
            mark_stalled(task["task_id"])
            recovered_stalled += 1
        elif task["status"] == "queued":
            qm.pending_tasks[task["task_id"]] = task
            await qm.queue().put(task)
            recovered_queued += 1

    if recovered_queued or recovered_stalled:
        logger.info(
            "Recovery: %d queued task(s) restored, %d assigned task(s) marked stalled",
            recovered_queued, recovered_stalled,
        )

    logger.info("=" * 55)
    logger.info("  MCP Task Bridge Server (Desktop Backend)")
    logger.info("  API          : http://127.0.0.1:8765")
    logger.info("  MCP SSE      : http://127.0.0.1:8765/mcp/sse")
    logger.info("  WebSocket    : ws://127.0.0.1:8765/ws")
    logger.info("  API Docs     : http://127.0.0.1:8765/docs")
    logger.info("=" * 55)
    cleanup_task = asyncio.create_task(periodic_cleanup())
    watchdog_task = asyncio.create_task(stall_watchdog())
    health_broadcast_task = asyncio.create_task(_periodic_health_broadcast())
    yield
    cleanup_task.cancel()
    watchdog_task.cancel()
    health_broadcast_task.cancel()
    logger.info("Server shutting down.")


app = FastAPI(title="MCP Task Bridge", version="2.0.0", lifespan=lifespan)

# CORS — allow Electron renderer to call the API
app.add_middleware(
    CORSMiddleware,
    allow_origins=["http://localhost:5173", "http://127.0.0.1:5173", "app://.", "file://"],
    allow_methods=["*"],
    allow_headers=["*"],
)

# API Routers
app.include_router(tasks.router)
app.include_router(workspaces.router)
app.include_router(runtime.router)
app.include_router(compat.router)


# WebSocket
@app.websocket("/ws")
async def websocket_endpoint(ws: WebSocket):
    await hub.connect(ws)
    try:
        while True:
            data = await ws.receive_text()
            if data == "ping":
                await ws.send_text("pong")
    except WebSocketDisconnect:
        hub.disconnect(ws)
    except Exception:
        logger.error("WebSocket unexpected error", exc_info=True)
        hub.disconnect(ws)


# MCP SSE
app.mount("/mcp", mcp.sse_app())
