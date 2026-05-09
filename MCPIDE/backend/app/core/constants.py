"""
Shared constants for file system operations.
Loaded from shared/constants.json — single source of truth for both
Python backend and Electron main process (electron/ipc/fileSystem.ts).
"""

import json
import os

_SHARED_JSON = os.path.join(
    os.path.dirname(__file__), "..", "..", "..", "shared", "constants.json"
)

def _load_shared() -> dict:
    try:
        with open(_SHARED_JSON, encoding="utf-8") as f:
            return json.load(f)
    except FileNotFoundError:
        # Fallback if shared file missing (e.g. during test)
        return {}

_data = _load_shared()

IGNORE_DIRS: set[str] = set(_data.get("IGNORE_DIRS", [
    ".git", ".svn", ".hg", "node_modules", "__pycache__", ".venv", "venv",
    ".tox", ".mypy_cache", ".pytest_cache", "dist", "build", ".next",
    ".nuxt", ".idea", ".vs", ".vscode", "target", "bin", "obj",
]))

IGNORE_EXTS: set[str] = set(_data.get("IGNORE_EXTS", [
    ".pyc", ".pyo", ".exe", ".dll", ".so", ".dylib", ".class", ".o",
]))

BINARY_EXTS: set[str] = set(_data.get("BINARY_EXTS", [
    ".exe", ".dll", ".so", ".dylib", ".o", ".obj", ".bin", ".dat",
    ".pyc", ".pyo", ".pyz", ".pkg", ".class",
    ".zip", ".tar", ".gz", ".bz2", ".xz", ".7z", ".rar", ".jar", ".whl",
    ".png", ".jpg", ".jpeg", ".gif", ".bmp", ".ico", ".webp", ".svg",
    ".mp3", ".mp4", ".avi", ".mov", ".mkv", ".wav", ".flac",
    ".pdf", ".doc", ".docx", ".xls", ".xlsx", ".ppt", ".pptx",
    ".db", ".sqlite", ".sqlite3", ".mdb",
    ".ttf", ".otf", ".woff", ".woff2", ".eot",
]))
