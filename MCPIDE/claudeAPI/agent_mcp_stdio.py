"""
MCP stdio wrapper for claudeAPI Bridge Agent.

This script runs as an MCP server via stdio transport.
It wraps the claudeAPI HTTP agent endpoints as MCP tools,
allowing VS Code Copilot to interact with the bridge.

Usage in .vscode/mcp.json:
{
  "servers": {
    "claudeapi-bridge": {
      "command": "python",
      "args": ["agent_mcp_stdio.py"]
    }
  }
}
"""

import json
import logging
import sys
import os

# Ensure all logging goes to stderr only (stdout is for MCP JSON-RPC protocol)
logging.basicConfig(level=logging.WARNING, stream=sys.stderr)
logger = logging.getLogger("claudeapi-agent-mcp")

# Suppress noisy loggers
logging.getLogger("httpx").setLevel(logging.WARNING)
logging.getLogger("httpcore").setLevel(logging.WARNING)

import httpx
from mcp.server.fastmcp import FastMCP

# Configuration
CLAUDEAPI_BASE = os.environ.get("CLAUDEAPI_URL", "http://127.0.0.1:9000")

mcp = FastMCP("claudeapi-bridge")

# Lazy client initialization (avoid event loop issues at import time)
_client = None


def _get_client():
    global _client
    if _client is None:
        _client = httpx.AsyncClient(base_url=CLAUDEAPI_BASE, timeout=120)
    return _client


@mcp.tool()
async def heartbeat() -> str:
    """向 claudeAPI 发送心跳保持在线。每次 wait_for_task 前调用。"""
    try:
        client = _get_client()
        r = await client.post("/bridge/agent/heartbeat")
        data = r.json()
        return f"heartbeat OK (count={data.get('heartbeat_count', '?')})"
    except Exception as e:
        return f"heartbeat error: {e}"


@mcp.tool()
async def wait_for_task(timeout: int = 30) -> str:
    """
    等待 web 聊天的用户消息（长轮询）。

    返回 idle 时立即再次调用 heartbeat + wait_for_task。
    返回 task 时读取 content 中 [user]: 后的消息，生成回答后调用 submit_result。
    """
    try:
        client = _get_client()
        r = await client.get("/bridge/agent/wait", params={"timeout": timeout})
        data = r.json()

        if data.get("status") == "idle":
            return "idle - no tasks, call heartbeat then wait_for_task again"

        if data.get("status") == "task":
            task_id = data.get("task_id", "")
            content = data.get("content", "")
            return f"TASK task_id={task_id}\n\n{content}"

        return f"unexpected: {r.text}"
    except Exception as e:
        return f"wait_for_task error: {e}"


@mcp.tool()
async def submit_result(task_id: str, result: str) -> str:
    """提交回答给用户。提交后立即回到 heartbeat + wait_for_task 循环。"""
    try:
        client = _get_client()
        r = await client.post("/bridge/agent/submit", json={
            "task_id": task_id,
            "result": result,
        })
        data = r.json()
        if data.get("status") == "ok":
            return f"submitted OK for {task_id}"
        return f"submit error: {r.text}"
    except Exception as e:
        return f"submit_result error: {e}"


@mcp.tool()
async def peek_queue() -> str:
    """查看 bridge 状态（队列深度、agent 状态等）。"""
    try:
        client = _get_client()
        r = await client.get("/bridge/status")
        return r.text
    except Exception as e:
        return f"peek_queue error: {e}"


if __name__ == "__main__":
    mcp.run(transport="stdio")
