"""
OpenAIProxy — Forward requests to the OpenAI Chat Completions API.

Handles both streaming (SSE) and non-streaming responses.
"""

import logging
from typing import AsyncIterator

import httpx

from ..config import settings
from .base import BaseProxy

logger = logging.getLogger("claudeapi.proxy.openai")

_TIMEOUT = httpx.Timeout(connect=10, read=300, write=30, pool=10)


class OpenAIProxy(BaseProxy):

    def name(self) -> str:
        return "openai"

    def _build_headers(self, client_headers: dict) -> dict:
        """
        Build upstream headers.
        - Use client's Authorization if present, else fall back to config.
        """
        auth = client_headers.get("authorization", "")
        if not auth and settings.openai_api_key:
            auth = f"Bearer {settings.openai_api_key}"
        return {
            "authorization": auth,
            "content-type": "application/json",
        }

    async def forward(self, body: dict, headers: dict) -> dict:
        """Non-streaming: POST to /v1/chat/completions."""
        body_copy = {**body, "stream": False}
        upstream_headers = self._build_headers(headers)
        url = f"{settings.openai_base_url}/v1/chat/completions"

        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            resp = await client.post(url, json=body_copy, headers=upstream_headers)

        if resp.status_code != 200:
            logger.warning("OpenAI upstream error %s: %s", resp.status_code, resp.text[:200])

        return resp.json()

    async def forward_stream(self, body: dict, headers: dict) -> AsyncIterator[bytes]:
        """Streaming: POST to /v1/chat/completions with stream=true."""
        body_copy = {**body, "stream": True}
        upstream_headers = self._build_headers(headers)
        url = f"{settings.openai_base_url}/v1/chat/completions"

        async with httpx.AsyncClient(timeout=_TIMEOUT) as client:
            async with client.stream(
                "POST", url, json=body_copy, headers=upstream_headers,
            ) as resp:
                if resp.status_code != 200:
                    error_body = await resp.aread()
                    logger.warning("OpenAI stream error %s: %s", resp.status_code, error_body[:200])
                    yield error_body
                    return

                async for chunk in resp.aiter_bytes():
                    yield chunk
