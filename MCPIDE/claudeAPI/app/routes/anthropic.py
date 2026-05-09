"""
Anthropic-compatible route: POST /v1/messages

Accepts requests in Anthropic Messages API format and forwards to upstream.
"""

import logging

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse, StreamingResponse

from ..proxy.router import get_proxy_for_model

logger = logging.getLogger("claudeapi.routes.anthropic")

router = APIRouter(tags=["anthropic"])


@router.post("/v1/messages")
async def create_message(request: Request):
    """
    Anthropic Messages API compatible endpoint.

    Accepts the same request body as https://api.anthropic.com/v1/messages
    and forwards it to the configured upstream.
    """
    body = await request.json()
    headers = {k.lower(): v for k, v in request.headers.items()}
    model = body.get("model", "")
    stream = body.get("stream", False)

    logger.info("POST /v1/messages model=%s stream=%s", model, stream)

    proxy = get_proxy_for_model(model)

    if stream:
        return StreamingResponse(
            proxy.forward_stream(body, headers),
            media_type="text/event-stream",
            headers={
                "cache-control": "no-cache",
                "connection": "keep-alive",
            },
        )

    result = await proxy.forward(body, headers)
    status = result.get("type") == "error" and 400 or 200
    return JSONResponse(content=result, status_code=status)
