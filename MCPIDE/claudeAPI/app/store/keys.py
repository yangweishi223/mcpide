"""
API Key management — CRUD operations for api_keys table.
"""

import logging
import uuid
from datetime import datetime, timezone

from .database import connect, get_lock

logger = logging.getLogger("claudeapi.store.keys")


def create_key(name: str = "", key_value: str | None = None) -> dict:
    """Create a new API key. Returns the key record with plain-text key_value."""
    key_id = uuid.uuid4().hex[:12]
    if key_value is None:
        key_value = f"sk-proxy-{uuid.uuid4().hex}"
    now = datetime.now(timezone.utc).isoformat()

    lock = get_lock()
    with lock:
        conn = connect()
        try:
            conn.execute(
                "INSERT INTO api_keys (key_id, key_value, name, enabled, created_at) VALUES (?, ?, ?, 1, ?)",
                (key_id, key_value, name, now),
            )
            conn.commit()
        finally:
            conn.close()

    logger.info("API key created: %s (%s)", key_id, name or "unnamed")
    return {"key_id": key_id, "key_value": key_value, "name": name, "created_at": now}


def list_keys() -> list[dict]:
    """List all API keys (without exposing full key_value)."""
    lock = get_lock()
    with lock:
        conn = connect()
        try:
            rows = conn.execute(
                "SELECT key_id, name, enabled, created_at, last_used FROM api_keys ORDER BY created_at DESC"
            ).fetchall()
            return [dict(r) for r in rows]
        finally:
            conn.close()


def validate_key(key_value: str) -> str | None:
    """Check if a key_value is valid and enabled. Returns key_id or None."""
    lock = get_lock()
    with lock:
        conn = connect()
        try:
            row = conn.execute(
                "SELECT key_id, enabled FROM api_keys WHERE key_value = ?",
                (key_value,),
            ).fetchone()
            if row and row["enabled"]:
                # Update last_used
                conn.execute(
                    "UPDATE api_keys SET last_used = ? WHERE key_id = ?",
                    (datetime.now(timezone.utc).isoformat(), row["key_id"]),
                )
                conn.commit()
                return row["key_id"]
            return None
        finally:
            conn.close()


def disable_key(key_id: str) -> bool:
    """Disable an API key."""
    lock = get_lock()
    with lock:
        conn = connect()
        try:
            cur = conn.execute(
                "UPDATE api_keys SET enabled = 0 WHERE key_id = ?", (key_id,),
            )
            conn.commit()
            return cur.rowcount > 0
        finally:
            conn.close()


def delete_key(key_id: str) -> bool:
    """Delete an API key."""
    lock = get_lock()
    with lock:
        conn = connect()
        try:
            cur = conn.execute("DELETE FROM api_keys WHERE key_id = ?", (key_id,))
            conn.commit()
            return cur.rowcount > 0
        finally:
            conn.close()
