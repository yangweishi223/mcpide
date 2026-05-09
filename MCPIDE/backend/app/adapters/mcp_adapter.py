import asyncio
import json
import logging
import os
from datetime import datetime, timezone

from mcp.server.fastmcp import FastMCP, Image

logger = logging.getLogger("mcpide.mcp")

from ..core.queue_manager import qm
from ..core.event_hub import hub
from ..core.task_store import mark_assigned, mark_completed

mcp = FastMCP("task-bridge")


@mcp.tool()
async def wait_for_task(timeout: int = 120):
    """
    \u7b49\u5f85\u5e76\u83b7\u53d6\u4e0b\u4e00\u4e2a\u5f85\u5904\u7406\u4efb\u52a1\uff08\u9ed8\u8ba4120\u79d2\u8d85\u65f6\uff09\u3002

    - \u6709\u4efb\u52a1\u65f6\u8fd4\u56de {"status":"task", "task_id":..., "content":..., "metadata":...}
    - \u8d85\u65f6\u65f6\u8fd4\u56de {"status":"idle"}\uff0c\u5fc5\u987b\u7acb\u5373\u518d\u6b21\u8c03\u7528

    content \u4e2d\u82e5\u5305\u542b [\u5de5\u4f5c\u533a: ...] \u524d\u7f00\uff0c\u8868\u793a\u7528\u6237\u6307\u5b9a\u4e86\u5de5\u4f5c\u76ee\u5f55\uff0c
    \u6240\u6709\u6587\u4ef6\u64cd\u4f5c\u5e94\u5728\u8be5\u8def\u5f84\u4e0b\u6267\u884c\u3002

    \u5982\u679c\u4efb\u52a1\u9644\u5e26\u56fe\u7247\uff0c\u56fe\u7247\u4f1a\u4f5c\u4e3a MCP Image \u5185\u5bb9\u4e00\u5e76\u8fd4\u56de\uff0c\u8bf7\u76f4\u63a5\u5206\u6790\u56fe\u7247\u5185\u5bb9\u3002

    \u5904\u7406\u5b8c\u6210\u540e\u8bf7\u8c03\u7528 submit_result \u56de\u4f20\u7ed3\u679c\uff0c\u683c\u5f0f\u5efa\u8bae\uff1a
    - \u7eaf\u6587\u672c\u56de\u7b54\uff1a\u76f4\u63a5\u8fd4\u56de\u6587\u672c
    - \u6d89\u53ca\u6587\u4ef6\u64cd\u4f5c\uff1a\u8fd4\u56de JSON {"files_changed":["\u76f8\u5bf9\u8def\u5f84",...],"summary":"\u63cf\u8ff0"}
    """
    try:
        task = await asyncio.wait_for(qm.queue().get(), timeout=float(timeout))
        task["assigned_at"] = datetime.now(timezone.utc).isoformat()
        mark_assigned(task["task_id"])
        logger.info("Task dispatched: %s", task["task_id"])
        await hub.broadcast("task.assigned", {
            "task_id": task["task_id"],
        }, topic=f"task/{task['task_id']}")

        text_result = json.dumps({
            "status": "task",
            "task_id": task["task_id"],
            "content": task["content"],
            "metadata": task.get("metadata", {}),
            "created_at": task["created_at"],
        }, ensure_ascii=False)

        # If no images, return plain text as before
        image_paths = task.get("image_paths", [])
        if not image_paths:
            return text_result

        # Return multimodal: text + images
        result = [text_result]
        for img_info in image_paths:
            img_path = img_info.get("path", "")
            if os.path.isfile(img_path):
                try:
                    result.append(Image(path=img_path))
                    logger.info("Image attached: %s", img_path)
                except Exception as e:
                    logger.error("Image load failed: %s", img_path, exc_info=True)
                    result.append(f"[\u56fe\u7247\u52a0\u8f7d\u5931\u8d25: {img_path} - {e}]")
            else:
                result.append(f"[\u56fe\u7247\u6587\u4ef6\u4e0d\u5b58\u5728: {img_path}]")
        return result

    except asyncio.TimeoutError:
        return json.dumps({
            "status": "idle",
            "message": "\u961f\u5217\u6682\u65e0\u4efb\u52a1\uff0c\u8bf7\u7acb\u5373\u518d\u6b21\u8c03\u7528 wait_for_task",
        }, ensure_ascii=False)


@mcp.tool()
async def submit_result(task_id: str, result: str) -> str:
    """
    \u63d0\u4ea4\u4efb\u52a1\u5904\u7406\u7ed3\u679c\u3002\u63d0\u4ea4\u540e\u7acb\u5373\u8c03\u7528 wait_for_task \u7ee7\u7eed\u5faa\u73af\u3002

    result \u683c\u5f0f\u5efa\u8bae\uff1a
    - \u7eaf\u6587\u672c\u56de\u7b54\u76f4\u63a5\u8fd4\u56de
    - \u6587\u4ef6\u64cd\u4f5c\u8fd4\u56de JSON: {"files_changed":["src/app.js"],"summary":"\u5df2\u521b\u5efa..."}
    """
    if task_id not in qm.pending_tasks:
        return json.dumps({
            "status": "error",
            "message": f"\u672a\u77e5 task_id: {task_id}",
        }, ensure_ascii=False)

    qm.results[task_id] = {
        "task_id": task_id,
        "result": result,
        "completed_at": datetime.now(timezone.utc).isoformat(),
        "original_content": qm.pending_tasks[task_id]["content"],
    }
    qm.tasks_processed += 1
    mark_completed(task_id, result)
    logger.info("Result received: %s (total: %d)", task_id, qm.tasks_processed)
    await hub.broadcast("task.done", {
        "task_id": task_id,
        "result": result,
    }, topic=f"task/{task_id}")

    # Clean up temp images for this task
    for img_info in qm.pending_tasks[task_id].get("image_paths", []):
        try:
            img_path = img_info.get("path", "")
            if os.path.isfile(img_path):
                os.remove(img_path)
        except Exception:
            logger.warning("Failed to clean temp image: %s", img_info.get("path", ""), exc_info=True)

    return json.dumps({"status": "ok", "task_id": task_id}, ensure_ascii=False)


@mcp.tool()
async def peek_queue() -> str:
    """\u67e5\u770b\u5f53\u524d\u961f\u5217\u4e0e\u7ed3\u679c\u72b6\u6001\uff0c\u4e0d\u6d88\u8017\u4efb\u52a1\u3002"""
    pending_ids = [k for k in qm.pending_tasks if k not in qm.results]
    return json.dumps({
        "queue_depth": qm.queue().qsize(),
        "completed_count": len(qm.results),
        "pending_task_ids": pending_ids,
        "completed_task_ids": list(qm.results.keys()),
    }, ensure_ascii=False)


@mcp.tool()
async def heartbeat(status: str = "idle") -> str:
    """\u6bcf\u8f6e\u5faa\u73af\u8c03\u7528\u4e00\u6b21\u5fc3\u8df3\uff0c\u8bc1\u660e\u4f1a\u8bdd\u5b58\u6d3b\u3002\u8c03\u7528\u540e\u7acb\u5373\u8c03\u7528 wait_for_task\u3002"""
    qm.last_heartbeat_at = datetime.now(timezone.utc).isoformat()
    qm.heartbeat_count += 1
    return json.dumps({
        "status": "ok",
        "heartbeat_count": qm.heartbeat_count,
        "tasks_processed": qm.tasks_processed,
        "server_time": qm.last_heartbeat_at,
    }, ensure_ascii=False)
