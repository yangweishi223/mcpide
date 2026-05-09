"""
MCP Task Bridge Server — Thin entry point
==========================================
All logic lives in backend.app.main.
This file is kept so that `python server.py` and `start.bat` continue to work
exactly as before, and the MCP SSE endpoint remains at /mcp/sse.
"""

from backend.app.main import app  # noqa: F401

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("backend.app.main:app", host="127.0.0.1", port=8765, reload=False, log_level="info")
