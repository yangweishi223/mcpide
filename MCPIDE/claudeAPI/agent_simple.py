"""
Simple HTTP agent for claudeAPI bridge mode.

This agent:
1. Sends heartbeat to claudeAPI
2. Long-polls for tasks via /bridge/agent/wait
3. Generates a response (echo + AI simulation)
4. Submits result via /bridge/agent/submit
5. Repeats

Usage:
    python agent_simple.py [--port 9000]

Environment:
    CLAUDEAPI_URL=http://127.0.0.1:9000  # Override base URL
"""

import httpx
import time
import sys
import os

BASE = os.environ.get("CLAUDEAPI_URL", "http://127.0.0.1:9000")
if len(sys.argv) > 2 and sys.argv[1] == "--port":
    BASE = f"http://127.0.0.1:{sys.argv[2]}"

client = httpx.Client(timeout=60)

print(f"[Agent] Connecting to {BASE}")
print("[Agent] Starting heartbeat → wait → process → submit loop")
print("[Agent] Press Ctrl+C to stop\n")

while True:
    try:
        # 1. Heartbeat
        r = client.post(f"{BASE}/bridge/agent/heartbeat")
        hb = r.json()
        hb_count = hb.get("heartbeat_count", 0)

        # 2. Wait for task
        r = client.get(f"{BASE}/bridge/agent/wait", params={"timeout": 30})
        data = r.json()

        if data.get("status") == "idle":
            continue

        if data.get("status") != "task":
            continue

        task_id = data["task_id"]
        content = data["content"]
        print(f"[Agent] Task {task_id}: {content[:100]}...")

        # 3. Process - simple echo/AI response
        # Extract the actual user message from the formatted content
        lines = content.split("\n")
        user_msg = ""
        for line in lines:
            if line.startswith("[user]:"):
                user_msg = line[7:].strip()

        if not user_msg:
            user_msg = content

        # Generate response
        response = (
            f"你好！我是通过 claudeAPI Bridge 连接的 Agent。\n\n"
            f"你发送的消息是：「{user_msg}」\n\n"
            f"这条回复证明了完整的通信链路：\n"
            f"网页 → claudeAPI → 任务队列 → Agent → 返回结果 → 网页\n\n"
            f"Bridge 模式工作正常！"
        )

        # 4. Submit result
        r = client.post(f"{BASE}/bridge/agent/submit", json={
            "task_id": task_id,
            "result": response,
        })
        print(f"[Agent] Submitted result for {task_id}: {r.json()}")

    except KeyboardInterrupt:
        print("\n[Agent] Stopped.")
        break
    except Exception as e:
        print(f"[Agent] Error: {e}")
        time.sleep(2)
