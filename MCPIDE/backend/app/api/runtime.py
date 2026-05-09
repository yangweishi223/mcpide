from fastapi import APIRouter

from ..core.queue_manager import qm
from ..core.event_hub import hub

router = APIRouter(tags=["runtime"])


async def health():
    return {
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


router.add_api_route("/api/runtime/health", health, methods=["GET"])
