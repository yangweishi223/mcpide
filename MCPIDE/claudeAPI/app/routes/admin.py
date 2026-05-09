"""
Admin routes: usage stats, API key management.
"""

import logging

from fastapi import APIRouter
from fastapi.responses import JSONResponse

from ..store.usage import get_usage_summary
from ..store.keys import list_keys

logger = logging.getLogger("claudeapi.routes.admin")

router = APIRouter(prefix="/admin", tags=["admin"])


@router.get("/stats")
async def usage_stats():
    """Get usage statistics."""
    return JSONResponse(content=get_usage_summary())


@router.get("/keys")
async def api_keys():
    """List registered API keys (masked)."""
    keys = list_keys()
    # Mask keys for safety
    masked = []
    for k in keys:
        masked.append({
            "key_id": k["key_id"],
            "name": k["name"],
            "enabled": k["enabled"],
            "created_at": k["created_at"],
            "last_used": k["last_used"],
        })
    return JSONResponse(content={"keys": masked})
