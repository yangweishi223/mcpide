"""
Usage tracking — log and query API usage statistics.
"""

import logging
from datetime import datetime, timezone

from .database import connect, get_lock

logger = logging.getLogger("claudeapi.store.usage")


def log_usage(
    model: str,
    input_tokens: int = 0,
    output_tokens: int = 0,
    latency_ms: int = 0,
    status_code: int = 200,
    key_id: str | None = None,
) -> None:
    """Record a usage entry."""
    lock = get_lock()
    with lock:
        conn = connect()
        try:
            conn.execute(
                """INSERT INTO usage_logs
                   (key_id, model, input_tokens, output_tokens, latency_ms, status_code, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?)""",
                (key_id, model, input_tokens, output_tokens, latency_ms, status_code,
                 datetime.now(timezone.utc).isoformat()),
            )
            conn.commit()
        except Exception:
            logger.error("Failed to log usage", exc_info=True)
        finally:
            conn.close()


def log_request(
    method: str,
    path: str,
    model: str | None = None,
    status_code: int = 200,
    latency_ms: int = 0,
    key_id: str | None = None,
) -> None:
    """Record a request log entry."""
    lock = get_lock()
    with lock:
        conn = connect()
        try:
            conn.execute(
                """INSERT INTO request_logs
                   (key_id, method, path, model, status_code, latency_ms, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?)""",
                (key_id, method, path, model, status_code, latency_ms,
                 datetime.now(timezone.utc).isoformat()),
            )
            conn.commit()
        except Exception:
            logger.error("Failed to log request", exc_info=True)
        finally:
            conn.close()


def get_usage_summary() -> dict:
    """Get aggregated usage statistics."""
    lock = get_lock()
    with lock:
        conn = connect()
        try:
            # Total requests
            total = conn.execute("SELECT COUNT(*) as cnt FROM usage_logs").fetchone()["cnt"]

            # Total tokens
            tokens = conn.execute(
                "SELECT COALESCE(SUM(input_tokens),0) as inp, COALESCE(SUM(output_tokens),0) as out FROM usage_logs"
            ).fetchone()

            # Per-model breakdown
            models = conn.execute(
                """SELECT model,
                          COUNT(*) as requests,
                          SUM(input_tokens) as input_tokens,
                          SUM(output_tokens) as output_tokens,
                          AVG(latency_ms) as avg_latency_ms
                   FROM usage_logs
                   GROUP BY model
                   ORDER BY requests DESC"""
            ).fetchall()

            # Recent errors
            errors = conn.execute(
                """SELECT COUNT(*) as cnt FROM usage_logs WHERE status_code >= 400"""
            ).fetchone()["cnt"]

            return {
                "total_requests": total,
                "total_input_tokens": tokens["inp"],
                "total_output_tokens": tokens["out"],
                "total_errors": errors,
                "by_model": [dict(m) for m in models],
            }
        finally:
            conn.close()


def cleanup_old_logs(max_age_seconds: int = 86400 * 30) -> int:
    """Remove usage logs older than max_age_seconds. Returns count removed."""
    from datetime import timedelta
    cutoff = (datetime.now(timezone.utc) - timedelta(seconds=max_age_seconds)).isoformat()
    lock = get_lock()
    with lock:
        conn = connect()
        try:
            cur = conn.execute("DELETE FROM usage_logs WHERE created_at < ?", (cutoff,))
            cur2 = conn.execute("DELETE FROM request_logs WHERE created_at < ?", (cutoff,))
            conn.commit()
            return cur.rowcount + cur2.rowcount
        finally:
            conn.close()
