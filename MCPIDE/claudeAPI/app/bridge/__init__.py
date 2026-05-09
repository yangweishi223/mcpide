"""
Standalone Task Queue Manager for claudeAPI.

Manages an in-memory asyncio.Queue with task lifecycle:
  queued → assigned → completed / stalled

Independent of MCPIDE — no external dependencies.
"""

import asyncio
import logging
from datetime import datetime, timezone
from typing import Optional

logger = logging.getLogger("claudeapi.bridge.queue")


class TaskQueue:
    """Singleton-style task queue with lifecycle tracking."""

    MAX_PENDING = 200

    def __init__(self):
        self._queue: Optional[asyncio.Queue] = None
        self.pending_tasks: dict[str, dict] = {}
        self.results: dict[str, dict] = {}
        self.waiters: dict[str, asyncio.Future] = {}  # task_id → future for API callers waiting
        self.session_started_at: Optional[str] = None
        self.last_heartbeat_at: Optional[str] = None
        self.heartbeat_count: int = 0
        self.tasks_processed: int = 0

    def queue(self) -> asyncio.Queue:
        if self._queue is None:
            self._queue = asyncio.Queue()
        return self._queue

    def reset(self):
        self._queue = asyncio.Queue()
        self.pending_tasks.clear()
        self.results.clear()
        self.waiters.clear()
        self.session_started_at = datetime.now(timezone.utc).isoformat()
        self.last_heartbeat_at = None
        self.heartbeat_count = 0
        self.tasks_processed = 0

    def is_agent_alive(self, stale_seconds: int = 300) -> bool:
        """Check if the Copilot agent has sent a heartbeat recently."""
        if self.last_heartbeat_at is None:
            return False
        last = datetime.fromisoformat(self.last_heartbeat_at)
        now = datetime.now(timezone.utc)
        return (now - last).total_seconds() < stale_seconds

    async def submit_task(self, task_id: str, content: str, metadata: dict | None = None) -> asyncio.Future:
        """
        Add a task to the queue and return a Future that resolves when result is submitted.
        The API route awaits this Future to get the Copilot agent's response.
        """
        now = datetime.now(timezone.utc).isoformat()
        task = {
            "task_id": task_id,
            "content": content,
            "metadata": metadata or {},
            "created_at": now,
        }
        self.pending_tasks[task_id] = task

        # Create a Future for the caller to await
        loop = asyncio.get_running_loop()
        future = loop.create_future()
        self.waiters[task_id] = future

        await self.queue().put(task)
        logger.info("Task queued: %s (queue depth: %d)", task_id, self.queue().qsize())

        return future

    def complete_task(self, task_id: str, result: str) -> bool:
        """
        Mark task as complete and resolve the waiting Future.
        Called by the MCP submit_result tool.
        """
        if task_id not in self.pending_tasks:
            return False

        self.results[task_id] = {
            "task_id": task_id,
            "result": result,
            "completed_at": datetime.now(timezone.utc).isoformat(),
        }
        self.tasks_processed += 1

        # Resolve the Future so the API caller gets the result
        future = self.waiters.pop(task_id, None)
        if future and not future.done():
            future.set_result(result)

        logger.info("Task completed: %s (total: %d)", task_id, self.tasks_processed)
        return True

    def cleanup_old(self, max_age_seconds: int = 3600) -> int:
        """Remove completed results older than max_age_seconds."""
        now = datetime.now(timezone.utc)
        expired = []
        for task_id, res in self.results.items():
            completed_at = res.get("completed_at")
            if not completed_at:
                continue
            try:
                age = (now - datetime.fromisoformat(completed_at)).total_seconds()
                if age > max_age_seconds:
                    expired.append(task_id)
            except (ValueError, TypeError):
                continue
        for task_id in expired:
            self.results.pop(task_id, None)
            self.pending_tasks.pop(task_id, None)
            self.waiters.pop(task_id, None)
        return len(expired)


# Global singleton
task_queue = TaskQueue()
