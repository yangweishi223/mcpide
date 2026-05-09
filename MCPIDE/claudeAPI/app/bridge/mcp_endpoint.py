"""
MCP SSE endpoint and tool definitions for claudeAPI Task Bridge.

Provides /mcp/sse endpoint for Copilot agent to connect via MCP protocol.
Exposes 4 tools: wait_for_task, submit_result, peek_queue, heartbeat.

Uses mcp SDK's FastMCP + StreamableHTTPSessionManager for SSE transport.
"""

import asyncio
import json
import logging
from datetime import datetime, timezone

from . import task_queue

logger = logging.getLogger("claudeapi.bridge.mcp_endpoint")

# --- Try to use mcp SDK (optional dependency) ---
_HAS_MCP_SDK = False
try:
    from mcp.server.fastmcp import FastMCP
    _HAS_MCP_SDK = True
except ImportError:
    logger.warning("mcp SDK not installed. MCP SSE endpoint disabled. Install: pip install mcp")


def create_mcp_server():
    """Create and configure an MCP server with task bridge tools."""
    if not _HAS_MCP_SDK:
        return None

    mcp = FastMCP("claudeapi-bridge")

    @mcp.tool()
    async def wait_for_task(timeout: int = 120):
        """
        等待并获取下一个待处理任务（默认120秒超时）。

        - 有任务时返回 {"status":"task", "task_id":..., "content":..., "metadata":...}
        - 超时时返回 {"status":"idle"}，必须立即再次调用

        处理完成后请调用 submit_result 回传结果。
        """
        try:
            task = await asyncio.wait_for(
                task_queue.queue().get(), timeout=float(timeout)
            )
            task_queue.pending_tasks[task["task_id"]]["assigned_at"] = (
                datetime.now(timezone.utc).isoformat()
            )
            logger.info("Task dispatched to agent: %s", task["task_id"])

            return json.dumps({
                "status": "task",
                "task_id": task["task_id"],
                "content": task["content"],
                "metadata": task.get("metadata", {}),
                "created_at": task["created_at"],
            }, ensure_ascii=False)

        except asyncio.TimeoutError:
            return json.dumps({
                "status": "idle",
                "message": "队列暂无任务，请立即再次调用 wait_for_task",
            }, ensure_ascii=False)

    @mcp.tool()
    async def submit_result(task_id: str, result: str) -> str:
        """
        提交任务处理结果。提交后立即调用 wait_for_task 继续循环。

        result 格式建议：
        - 纯文本回答直接返回
        - 文件操作返回 JSON: {"files_changed":["src/app.js"],"summary":"..."}
        """
        ok = task_queue.complete_task(task_id, result)
        if not ok:
            return json.dumps({
                "status": "error",
                "message": f"未知 task_id: {task_id}",
            }, ensure_ascii=False)

        return json.dumps({"status": "ok", "task_id": task_id}, ensure_ascii=False)

    @mcp.tool()
    async def peek_queue() -> str:
        """查看当前队列与结果状态，不消耗任务。"""
        pending_ids = [k for k in task_queue.pending_tasks if k not in task_queue.results]
        return json.dumps({
            "queue_depth": task_queue.queue().qsize(),
            "completed_count": len(task_queue.results),
            "pending_task_ids": pending_ids,
            "completed_task_ids": list(task_queue.results.keys()),
        }, ensure_ascii=False)

    @mcp.tool()
    async def heartbeat(status: str = "idle") -> str:
        """每轮循环调用一次心跳，证明 agent 会话存活。调用后立即调用 wait_for_task。"""
        task_queue.last_heartbeat_at = datetime.now(timezone.utc).isoformat()
        task_queue.heartbeat_count += 1
        return json.dumps({
            "status": "ok",
            "heartbeat_count": task_queue.heartbeat_count,
            "tasks_processed": task_queue.tasks_processed,
            "server_time": task_queue.last_heartbeat_at,
        }, ensure_ascii=False)

    return mcp


# Singleton MCP server
_mcp_server = None


def get_mcp_server():
    """Get or create the MCP server singleton."""
    global _mcp_server
    if _mcp_server is None:
        _mcp_server = create_mcp_server()
    return _mcp_server
