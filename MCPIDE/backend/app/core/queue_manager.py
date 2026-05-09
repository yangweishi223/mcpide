import asyncio
import logging
from datetime import datetime, timezone
from typing import Optional

from .constants import IGNORE_DIRS, IGNORE_EXTS  # noqa: F401 — re-exported for importers

logger = logging.getLogger("mcpide.queue")


class QueueManager:
    MAX_PENDING = 100  # Maximum number of concurrent pending tasks

    def __init__(self):
        self._queue: Optional[asyncio.Queue] = None
        self.results: dict[str, dict] = {}
        self.pending_tasks: dict[str, dict] = {}
        self.session_started_at: Optional[str] = None
        self.last_heartbeat_at: Optional[str] = None
        self.heartbeat_count: int = 0
        self.tasks_processed: int = 0
        self.workspace_path: Optional[str] = None

    def queue(self) -> asyncio.Queue:
        if self._queue is None:
            self._queue = asyncio.Queue()
        return self._queue

    def reset(self):
        self._queue = asyncio.Queue()
        self.results.clear()
        self.pending_tasks.clear()
        self.session_started_at = datetime.now(timezone.utc).isoformat()
        self.last_heartbeat_at = None
        self.heartbeat_count = 0
        self.tasks_processed = 0

    def is_session_alive(self, stale_seconds: int = 600) -> bool:
        if self.last_heartbeat_at is None:
            return False
        last = datetime.fromisoformat(self.last_heartbeat_at)
        now = datetime.now(timezone.utc)
        return (now - last).total_seconds() < stale_seconds

    def cleanup_old(self, max_age_seconds: int = 3600) -> int:
        """Remove completed results older than max_age_seconds. Returns count removed."""
        now = datetime.now(timezone.utc)
        expired = []
        for task_id, result in self.results.items():
            completed_at = result.get("completed_at")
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
        return len(expired)


qm = QueueManager()


async def periodic_cleanup(interval_seconds: int = 600, max_age_seconds: int = 86400):
    """Background coroutine that periodically cleans up old task results and DB records."""
    from .task_store import cleanup_old_tasks

    while True:
        await asyncio.sleep(interval_seconds)
        removed_mem = qm.cleanup_old(max_age_seconds=3600)
        removed_db = cleanup_old_tasks(max_age_seconds=max_age_seconds)
        if removed_mem or removed_db:
            logger.info("Cleanup: %d memory, %d DB record(s) removed", removed_mem, removed_db)


async def stall_watchdog(interval_seconds: int = 30, stall_timeout: int = 300):
    """Detect tasks stuck in 'assigned' state and mark them stalled."""
    from .task_store import get_stalled_candidates, mark_stalled
    from .event_hub import hub

    while True:
        await asyncio.sleep(interval_seconds)
        stalled = get_stalled_candidates(stall_timeout)
        for task in stalled:
            tid = task["task_id"]
            mark_stalled(tid)
            logger.warning("Task stalled: %s (assigned %s)", tid, task.get("assigned_at"))
            await hub.broadcast("task.stalled", {"task_id": tid}, topic=f"task/{tid}")
