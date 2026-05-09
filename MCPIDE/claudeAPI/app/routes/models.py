"""
Models route: GET /v1/models

Returns available models list (OpenAI-compatible format).
"""

import logging

from fastapi import APIRouter
from fastapi.responses import JSONResponse

from ..config import settings

logger = logging.getLogger("claudeapi.routes.models")

router = APIRouter(tags=["models"])

# Available model definitions
_MODELS = [
    # Anthropic models
    {"id": "claude-sonnet-4-20250514", "object": "model", "owned_by": "anthropic", "active": True},
    {"id": "claude-opus-4-20250514", "object": "model", "owned_by": "anthropic", "active": True},
    {"id": "claude-3-5-sonnet-20241022", "object": "model", "owned_by": "anthropic", "active": True},
    {"id": "claude-3-5-haiku-20241022", "object": "model", "owned_by": "anthropic", "active": True},
    # OpenAI models (if key configured)
    {"id": "gpt-4o", "object": "model", "owned_by": "openai", "requires": "openai"},
    {"id": "gpt-4o-mini", "object": "model", "owned_by": "openai", "requires": "openai"},
    {"id": "o1", "object": "model", "owned_by": "openai", "requires": "openai"},
]


@router.get("/v1/models")
async def list_models():
    """List available models."""
    models = []
    for m in _MODELS:
        # Only show OpenAI models if OpenAI key is configured
        if m.get("requires") == "openai" and not settings.openai_api_key:
            continue
        models.append({
            "id": m["id"],
            "object": "model",
            "created": 1700000000,
            "owned_by": m["owned_by"],
        })
    return JSONResponse(content={
        "object": "list",
        "data": models,
    })


@router.get("/v1/models/{model_id}")
async def get_model(model_id: str):
    """Get a specific model."""
    for m in _MODELS:
        if m["id"] == model_id:
            return JSONResponse(content={
                "id": m["id"],
                "object": "model",
                "created": 1700000000,
                "owned_by": m["owned_by"],
            })
    return JSONResponse(
        content={"error": {"message": f"Model '{model_id}' not found", "type": "not_found_error"}},
        status_code=404,
    )
