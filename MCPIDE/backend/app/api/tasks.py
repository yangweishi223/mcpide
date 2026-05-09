import logging
import uuid
import base64
import os
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException

logger = logging.getLogger("mcpide.tasks")

from ..core.queue_manager import qm
from ..core.event_hub import hub
from ..core.task_store import (
    insert_task, mark_cancelled, get_task, get_db_stats,
    cleanup_old_tasks, clear_all_history,
)
from ..models.schemas import TaskRequest

router = APIRouter(tags=["tasks"])

PROJECT_ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), "..", ".."))
IMG_DIR = os.path.join(PROJECT_ROOT, "temp_images")


async def create_task(req: TaskRequest):
    # Check pending task limit
    active_pending = len([k for k in qm.pending_tasks if k not in qm.results])
    if active_pending >= qm.MAX_PENDING:
        raise HTTPException(429, f"待处理任务数已达上限 ({qm.MAX_PENDING})，请等待现有任务完成")

    task_id = uuid.uuid4().hex[:8]
    content = req.content

    # Save attached images to disk
    image_paths: list[dict] = []
    if req.images:
        os.makedirs(IMG_DIR, exist_ok=True)
        for img in req.images:
            safe_name = f"{task_id}_{img.filename}".replace(" ", "_")
            full_path = os.path.join(IMG_DIR, safe_name)
            try:
                with open(full_path, "wb") as f:
                    f.write(base64.b64decode(img.base64_data))
                image_paths.append({"path": full_path, "mime_type": img.mime_type})
                logger.info("Image saved: %s (%s)", full_path, img.mime_type)
            except Exception as e:
                logger.error("Failed to save image %s: %s", safe_name, e, exc_info=True)

    if qm.workspace_path or req.workspace_path:
        ws_path = req.workspace_path or qm.workspace_path
        content = f"[\u5de5\u4f5c\u533a: {ws_path}]\n\u8bf7\u5728\u4e0a\u8ff0\u5de5\u4f5c\u533a\u8def\u5f84\u4e0b\u6267\u884c\u4ee5\u4e0b\u4efb\u52a1\uff1a\n\n{content}"

    task = {
        "task_id": task_id,
        "content": content,
        "metadata": req.metadata or {},
        "created_at": datetime.now(timezone.utc).isoformat(),
        "original_input": req.content,
        "image_paths": image_paths,
    }
    qm.pending_tasks[task_id] = task
    await qm.queue().put(task)
    insert_task(
        task_id=task_id,
        content=content,
        original_input=req.content,
        metadata=req.metadata or {},
        image_paths=image_paths,
        created_at=task["created_at"],
    )
    logger.info("Queued: %s | %s", task_id, req.content[:60])
    await hub.broadcast("task.created", {
        "task_id": task_id,
        "content": req.content,
    }, topic=f"task/{task_id}")
    return {"status": "queued", "task_id": task_id}


async def get_task_result(task_id: str):
    if task_id in qm.results:
        return qm.results[task_id]
    if task_id in qm.pending_tasks:
        task = qm.pending_tasks[task_id]
        return {
            "status": "pending",
            "task_id": task_id,
            "created_at": task.get("created_at"),
            "assigned_at": task.get("assigned_at"),
        }
    db_task = get_task(task_id)
    if db_task:
        if db_task["status"] == "completed":
            return {
                "task_id": task_id,
                "result": db_task["result"],
                "completed_at": db_task["completed_at"],
                "original_content": db_task["original_input"],
            }
        return {"status": db_task["status"], "task_id": task_id}
    raise HTTPException(404, f"task_id '{task_id}' \u4e0d\u5b58\u5728")


async def list_tasks():
    return {
        "pending": [v for k, v in qm.pending_tasks.items() if k not in qm.results],
        "completed": list(qm.results.values()),
        "queue_depth": qm.queue().qsize(),
    }


async def cancel_task(task_id: str):
    if task_id in qm.results:
        raise HTTPException(400, "\u4efb\u52a1\u5df2\u5b8c\u6210\uff0c\u65e0\u6cd5\u53d6\u6d88")
    mark_cancelled(task_id)
    qm.pending_tasks.pop(task_id, None)
    await hub.broadcast("task.cancelled", {"task_id": task_id}, topic=f"task/{task_id}")
    logger.info("Task cancelled: %s", task_id)
    return {"status": "cancelled", "task_id": task_id}


async def retry_task(task_id: str):
    db_task = get_task(task_id)
    if not db_task:
        if task_id in qm.pending_tasks:
            db_task = qm.pending_tasks[task_id]
        else:
            raise HTTPException(404, f"task_id '{task_id}' \u4e0d\u5b58\u5728")
    mark_cancelled(task_id)
    qm.pending_tasks.pop(task_id, None)
    qm.results.pop(task_id, None)

    new_req = TaskRequest(
        content=db_task.get("original_input") or db_task.get("content", ""),
        metadata=db_task.get("metadata"),
    )
    return await create_task(new_req)


async def cleanup_tasks_api():
    removed = cleanup_old_tasks(max_age_seconds=86400)
    return {"status": "ok", "removed": removed}


async def clear_history_api():
    removed = clear_all_history()
    qm.results.clear()
    return {"status": "ok", "removed": removed}


async def task_stats_api():
    return get_db_stats()


router.add_api_route("/api/tasks", list_tasks, methods=["GET"])
router.add_api_route("/api/task", create_task, methods=["POST"])
router.add_api_route("/api/result/{task_id}", get_task_result, methods=["GET"])
router.add_api_route("/api/tasks/{task_id}/cancel", cancel_task, methods=["POST"])
router.add_api_route("/api/tasks/{task_id}/retry", retry_task, methods=["POST"])
router.add_api_route("/api/tasks/cleanup", cleanup_tasks_api, methods=["POST"])
router.add_api_route("/api/tasks/clear-history", clear_history_api, methods=["POST"])
router.add_api_route("/api/tasks/stats", task_stats_api, methods=["GET"])
router.add_api_route("/api/tasks", create_task, methods=["POST"])
router.add_api_route("/api/tasks", list_tasks, methods=["GET"])
router.add_api_route("/api/tasks/{task_id}", get_task_result, methods=["GET"])
router.add_api_route("/api/tasks/{task_id}/cancel", cancel_task, methods=["POST"])
router.add_api_route("/api/tasks/{task_id}/retry", retry_task, methods=["POST"])
