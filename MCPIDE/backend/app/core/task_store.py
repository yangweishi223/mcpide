"""
SQLite-backed task persistence.

DB location: backend/data/tasks.db (inside the project folder).
Provides CRUD + automatic/manual cleanup to prevent unbounded growth.
"""

import json
import logging
import os
import sqlite3
import threading
from datetime import datetime, timezone
from typing import Optional

logger = logging.getLogger("mcpide.store")

_DB_DIR = os.path.join(os.path.dirname(__file__), "..", "..", "data")
_DB_PATH = os.path.join(_DB_DIR, "tasks.db")

_CREATE_TABLE = """
CREATE TABLE IF NOT EXISTS tasks (
    task_id       TEXT PRIMARY KEY,
    content       TEXT NOT NULL,
    original_input TEXT NOT NULL DEFAULT '',
    metadata      TEXT NOT NULL DEFAULT '{}',
    image_paths   TEXT NOT NULL DEFAULT '[]',
    status        TEXT NOT NULL DEFAULT 'queued',
    created_at    TEXT NOT NULL,
    assigned_at   TEXT,
    completed_at  TEXT,
    result        TEXT
);
"""

_lock = threading.Lock()


def _connect() -> sqlite3.Connection:
    os.makedirs(_DB_DIR, exist_ok=True)
    conn = sqlite3.connect(_DB_PATH, timeout=5)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA busy_timeout=3000")
    return conn


def init_db() -> None:
    with _lock:
        conn = _connect()
        try:
            conn.execute(_CREATE_TABLE)
            conn.commit()
        finally:
            conn.close()
    logger.info("Task store initialized: %s", os.path.abspath(_DB_PATH))


def insert_task(
    task_id: str,
    content: str,
    original_input: str,
    metadata: dict,
    image_paths: list,
    created_at: str,
) -> None:
    with _lock:
        conn = _connect()
        try:
            conn.execute(
                """INSERT OR REPLACE INTO tasks
                   (task_id, content, original_input, metadata, image_paths, status, created_at)
                   VALUES (?, ?, ?, ?, ?, 'queued', ?)""",
                (task_id, content, original_input,
                 json.dumps(metadata, ensure_ascii=False),
                 json.dumps(image_paths, ensure_ascii=False),
                 created_at),
            )
            conn.commit()
        finally:
            conn.close()


def mark_assigned(task_id: str) -> None:
    now = datetime.now(timezone.utc).isoformat()
    with _lock:
        conn = _connect()
        try:
            conn.execute(
                "UPDATE tasks SET status='assigned', assigned_at=? WHERE task_id=?",
                (now, task_id),
            )
            conn.commit()
        finally:
            conn.close()


def mark_completed(task_id: str, result: str) -> None:
    now = datetime.now(timezone.utc).isoformat()
    with _lock:
        conn = _connect()
        try:
            conn.execute(
                "UPDATE tasks SET status='completed', result=?, completed_at=? WHERE task_id=?",
                (result, now, task_id),
            )
            conn.commit()
        finally:
            conn.close()


def mark_stalled(task_id: str) -> None:
    with _lock:
        conn = _connect()
        try:
            conn.execute(
                "UPDATE tasks SET status='stalled' WHERE task_id=?",
                (task_id,),
            )
            conn.commit()
        finally:
            conn.close()


def mark_cancelled(task_id: str) -> None:
    with _lock:
        conn = _connect()
        try:
            conn.execute(
                "UPDATE tasks SET status='cancelled' WHERE task_id=?",
                (task_id,),
            )
            conn.commit()
        finally:
            conn.close()


def get_task(task_id: str) -> Optional[dict]:
    with _lock:
        conn = _connect()
        try:
            row = conn.execute("SELECT * FROM tasks WHERE task_id=?", (task_id,)).fetchone()
            return _row_to_dict(row) if row else None
        finally:
            conn.close()


def get_tasks_by_status(status: str) -> list[dict]:
    with _lock:
        conn = _connect()
        try:
            rows = conn.execute(
                "SELECT * FROM tasks WHERE status=? ORDER BY created_at ASC", (status,)
            ).fetchall()
            return [_row_to_dict(r) for r in rows]
        finally:
            conn.close()


def get_incomplete_tasks() -> list[dict]:
    """Return tasks that are queued or assigned (need recovery on restart)."""
    with _lock:
        conn = _connect()
        try:
            rows = conn.execute(
                "SELECT * FROM tasks WHERE status IN ('queued', 'assigned') ORDER BY created_at ASC"
            ).fetchall()
            return [_row_to_dict(r) for r in rows]
        finally:
            conn.close()


def get_stalled_candidates(stall_seconds: int = 300) -> list[dict]:
    """Return assigned tasks older than stall_seconds without result."""
    with _lock:
        conn = _connect()
        try:
            rows = conn.execute(
                "SELECT * FROM tasks WHERE status='assigned' AND assigned_at IS NOT NULL"
            ).fetchall()
        finally:
            conn.close()

    now = datetime.now(timezone.utc)
    stalled = []
    for r in rows:
        d = _row_to_dict(r)
        try:
            assigned = datetime.fromisoformat(d["assigned_at"])
            if (now - assigned).total_seconds() > stall_seconds:
                stalled.append(d)
        except (ValueError, TypeError):
            continue
    return stalled


def cleanup_old_tasks(max_age_seconds: int = 86400) -> int:
    """Delete completed/cancelled tasks older than max_age_seconds. Returns count deleted."""
    cutoff = datetime.now(timezone.utc)
    with _lock:
        conn = _connect()
        try:
            rows = conn.execute(
                "SELECT task_id, completed_at, created_at FROM tasks WHERE status IN ('completed', 'cancelled')"
            ).fetchall()

            to_delete = []
            for r in rows:
                ts = r["completed_at"] or r["created_at"]
                try:
                    age = (cutoff - datetime.fromisoformat(ts)).total_seconds()
                    if age > max_age_seconds:
                        to_delete.append(r["task_id"])
                except (ValueError, TypeError):
                    continue

            if to_delete:
                placeholders = ",".join("?" * len(to_delete))
                conn.execute(f"DELETE FROM tasks WHERE task_id IN ({placeholders})", to_delete)
                conn.commit()
            return len(to_delete)
        finally:
            conn.close()


def clear_all_history() -> int:
    """Delete ALL completed, cancelled, and stalled tasks. Returns count deleted."""
    with _lock:
        conn = _connect()
        try:
            cursor = conn.execute(
                "DELETE FROM tasks WHERE status IN ('completed', 'cancelled', 'stalled')"
            )
            conn.commit()
            return cursor.rowcount
        finally:
            conn.close()


def get_db_stats() -> dict:
    """Return storage statistics."""
    with _lock:
        conn = _connect()
        try:
            counts = {}
            for status in ("queued", "assigned", "completed", "stalled", "cancelled"):
                row = conn.execute("SELECT COUNT(*) as c FROM tasks WHERE status=?", (status,)).fetchone()
                counts[status] = row["c"]
            counts["total"] = sum(counts.values())
            return counts
        finally:
            conn.close()


def _row_to_dict(row: sqlite3.Row) -> dict:
    d = dict(row)
    d["metadata"] = json.loads(d.get("metadata") or "{}")
    d["image_paths"] = json.loads(d.get("image_paths") or "[]")
    return d
