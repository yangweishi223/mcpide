"""
SQLite database management — connection, schema initialization.
"""

import logging
import os
import sqlite3
import threading

logger = logging.getLogger("claudeapi.store.database")

_DB_DIR = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(__file__))), "data")
_DB_PATH = os.path.join(_DB_DIR, "proxy.db")

_lock = threading.Lock()

_SCHEMA = """
-- API Key management
CREATE TABLE IF NOT EXISTS api_keys (
    key_id     TEXT PRIMARY KEY,
    key_value  TEXT NOT NULL,
    name       TEXT NOT NULL DEFAULT '',
    enabled    INTEGER NOT NULL DEFAULT 1,
    created_at TEXT NOT NULL,
    last_used  TEXT
);

-- Usage logs
CREATE TABLE IF NOT EXISTS usage_logs (
    id            INTEGER PRIMARY KEY AUTOINCREMENT,
    key_id        TEXT,
    model         TEXT NOT NULL,
    input_tokens  INTEGER NOT NULL DEFAULT 0,
    output_tokens INTEGER NOT NULL DEFAULT 0,
    latency_ms    INTEGER NOT NULL DEFAULT 0,
    status_code   INTEGER NOT NULL DEFAULT 200,
    created_at    TEXT NOT NULL
);

-- Request logs (optional, for debugging)
CREATE TABLE IF NOT EXISTS request_logs (
    id          INTEGER PRIMARY KEY AUTOINCREMENT,
    key_id      TEXT,
    method      TEXT NOT NULL,
    path        TEXT NOT NULL,
    model       TEXT,
    status_code INTEGER NOT NULL,
    latency_ms  INTEGER NOT NULL,
    created_at  TEXT NOT NULL
);
"""


def connect() -> sqlite3.Connection:
    """Create a new SQLite connection."""
    os.makedirs(_DB_DIR, exist_ok=True)
    conn = sqlite3.connect(_DB_PATH, timeout=5)
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA journal_mode=WAL")
    conn.execute("PRAGMA busy_timeout=3000")
    return conn


def init_db() -> None:
    """Initialize database schema."""
    with _lock:
        conn = connect()
        try:
            conn.executescript(_SCHEMA)
            conn.commit()
            logger.info("Database initialized: %s", os.path.abspath(_DB_PATH))
        finally:
            conn.close()


def get_lock() -> threading.Lock:
    """Return the database lock for thread-safe operations."""
    return _lock
