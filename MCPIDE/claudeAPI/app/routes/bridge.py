"""
Bridge routes: HTTP-based agent endpoints + status.

Provides:
- /bridge/status — Queue/agent status
- /bridge/task — Direct task creation
- /bridge/agent/heartbeat — Agent heartbeat (HTTP alternative to MCP)
- /bridge/agent/wait — Agent waits for next task (HTTP long-poll)
- /bridge/agent/submit — Agent submits result
"""

import asyncio
import logging

from datetime import datetime, timezone
from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

from ..bridge import task_queue

logger = logging.getLogger("claudeapi.routes.bridge")

router = APIRouter(tags=["bridge"])


@router.get("/bridge/status")
async def bridge_status():
    """Check the task bridge status — agent connection, queue depth, etc."""
    return {
        "agent_alive": task_queue.is_agent_alive(),
        "heartbeat_count": task_queue.heartbeat_count,
        "tasks_processed": task_queue.tasks_processed,
        "queue_depth": task_queue.queue().qsize(),
        "pending_count": len(task_queue.pending_tasks) - len(task_queue.results),
        "completed_count": len(task_queue.results),
        "last_heartbeat": task_queue.last_heartbeat_at,
    }


@router.post("/bridge/task")
async def create_task_direct(request: Request):
    """
    Directly create a task in the bridge queue (for testing or external integrations).
    Body: {"content": "...", "metadata": {...}}
    """
    import uuid
    body = await request.json()
    content = body.get("content", "")
    metadata = body.get("metadata", {})

    if not content:
        return JSONResponse(
            status_code=400,
            content={"error": {"message": "content is required", "type": "invalid_request_error"}},
        )

    task_id = f"direct-{uuid.uuid4().hex[:12]}"
    future = await task_queue.submit_task(task_id, content, metadata)

    return {
        "task_id": task_id,
        "status": "queued",
        "message": "Task queued. Agent will process it via MCP.",
    }


# ======================================================================
# HTTP-based Agent Endpoints (alternative to MCP SSE)
# ======================================================================

@router.post("/bridge/agent/heartbeat")
async def agent_heartbeat():
    """Agent heartbeat via HTTP."""
    task_queue.last_heartbeat_at = datetime.now(timezone.utc).isoformat()
    task_queue.heartbeat_count += 1
    return {
        "status": "ok",
        "heartbeat_count": task_queue.heartbeat_count,
        "tasks_processed": task_queue.tasks_processed,
        "server_time": task_queue.last_heartbeat_at,
    }


@router.get("/bridge/agent/wait")
async def agent_wait_for_task(timeout: int = 30):
    """
    Agent long-polls for next task. Returns task or idle status.
    This is the HTTP equivalent of MCP wait_for_task tool.
    """
    try:
        task = await asyncio.wait_for(
            task_queue.queue().get(), timeout=float(timeout)
        )
        task_queue.pending_tasks[task["task_id"]]["assigned_at"] = (
            datetime.now(timezone.utc).isoformat()
        )
        logger.info("Task dispatched to HTTP agent: %s", task["task_id"])
        return {
            "status": "task",
            "task_id": task["task_id"],
            "content": task["content"],
            "metadata": task.get("metadata", {}),
            "created_at": task["created_at"],
        }
    except asyncio.TimeoutError:
        return {"status": "idle", "message": "No tasks in queue"}


@router.post("/bridge/agent/submit")
async def agent_submit_result(request: Request):
    """
    Agent submits task result via HTTP.
    Body: {"task_id": "...", "result": "..."}
    """
    body = await request.json()
    task_id = body.get("task_id", "")
    result = body.get("result", "")

    if not task_id:
        return JSONResponse(status_code=400, content={"error": "task_id required"})

    ok = task_queue.complete_task(task_id, result)
    if not ok:
        return JSONResponse(
            status_code=404,
            content={"error": f"Unknown task_id: {task_id}"},
        )

    return {"status": "ok", "task_id": task_id}
